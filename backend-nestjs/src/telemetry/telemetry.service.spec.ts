// src/telemetry/telemetry.service.spec.ts
import { JwtPayload } from '@/auth/constants/auth.data';
import { DeviceService } from '@/devices/device.service';
import { RedisPipelineMock, RedisServiceMock } from '@/redis/constants/redis.data.mock';
import { RedisService } from '@/redis/redis.service';
import { RuleService } from '@/rules/rule.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { MockTransactionManager } from '@/shared/data/common.data.mock';
import { CompareOperatorEnum, OrderByEnum, TelemetryScopeEnum } from '@/shared/data/common.enum';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { UserRoleEnum, UserStatusEnum } from '@/users/constants/user.data';
import { WebsocketPayload } from '@/worker/websockets/constants/websocket.data';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { TelemetryBodyData } from './constants/telemetry.data';
import { DeviceLatestMetricCacheService } from './device-latest-metric-cache.service';
import { GetTelemetryHistoryDto } from './dto/telemetry.dto';
import { DeviceLatestMetric } from './entities/device-latest-metric.entity';
import { Telemetry } from './entities/telemetry.entity';
import { TelemetryBatchService } from './telemetry-batch.service';
import { TelemetryService } from './telemetry.service';

// Prevent any real ioredis client from being created during tests.
jest.mock('ioredis', () =>
  jest.fn().mockImplementation(() => ({
    on: jest.fn(),
    once: jest.fn(),
    off: jest.fn(),
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
    getex: jest.fn(),
    hset: jest.fn(),
    pipeline: jest.fn().mockReturnValue({
      del: jest.fn().mockReturnThis(),
      hset: jest.fn().mockReturnThis(),
      expire: jest.fn().mockReturnThis(),
      setex: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    defineCommand: jest.fn(),
    quit: jest.fn().mockResolvedValue('OK'),
    disconnect: jest.fn(),
    status: 'ready',
  })),
);

// ---------------------------------------------------------------
// Module-level mocks
// ---------------------------------------------------------------
const mockSingleFlightLock = jest.fn<
  Promise<{ status: string; data?: boolean }>,
  [RedisService, string, () => Promise<boolean>]
>();
const mockPublishWebsocketMessage = jest.fn<Promise<void>, [RedisService, string, WebsocketPayload]>();
const mockProcessTelemetryRawData = jest.fn<unknown, [DeviceLatestMetric]>();
const mockCompareTelemetryData = jest.fn<boolean, [unknown, unknown, CompareOperatorEnum]>();

type RedisTlClientMock = {
  hdel: jest.Mock<Promise<unknown>, [string, ...string[]]>;
  eval: jest.Mock<Promise<unknown>, [string, number, ...unknown[]]>;
  checkTelemetryLimit: jest.Mock<Promise<number>, [string, ...(string | number)[]]>;
  hset: jest.Mock<Promise<unknown>, [string, Record<string, unknown>]>;
  hgetall: jest.Mock<Promise<Record<string, unknown>>, [string]>;
  expiretime: jest.Mock<Promise<number>, [string]>;
  pipeline: jest.Mock<RedisPipelineMock, []>;
  del: jest.Mock<Promise<unknown>, [string]>;
  defineCommand: jest.Mock<void, [string, { lua: string; numberOfKeys: number }]>;
};

type RedisServiceMock1 = RedisServiceMock & {
  redisTlClient: RedisTlClientMock;
};

jest.mock('@/shared/utils/distributed-lock.util', () => ({
  singleFlightLock: (rs: RedisService, key: string, cb: () => Promise<boolean>) => mockSingleFlightLock(rs, key, cb),
}));

jest.mock('@/shared/utils/websocket.ultil', () => ({
  publishWebsocketMessage: (rs: RedisService, channel: string, payload: WebsocketPayload) =>
    mockPublishWebsocketMessage(rs, channel, payload),
}));

jest.mock('@/shared/utils/process-telemetry-data.util', () => ({
  processTelemetryRawData: (data: DeviceLatestMetric) => mockProcessTelemetryRawData(data),
}));

jest.mock('@/shared/utils/compare.util', () => ({
  compareTelemetryData: (a: unknown, b: unknown, op: CompareOperatorEnum) => mockCompareTelemetryData(a, b, op),
}));

describe('TelemetryService', () => {
  let service: TelemetryService;
  let module: TestingModule;

  let telemetryRepository: {
    find: jest.Mock;
  };
  let deviceLatestMetricRepository: {
    find: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let redisService: RedisServiceMock1;
  let deviceService: {
    validateDeviceOwnership: jest.Mock;
    getDeviceOwners: jest.Mock;
  };
  let ruleService: {
    checkThresholdAndProcess: jest.Mock;
    checkDeleteThreshold: jest.Mock;
  };
  let telemetryBatchService: {
    saveData: jest.Mock;
    getDataInQueue: jest.Mock;
  };
  let deviceLatestMetricCacheService: {
    getMulti: jest.Mock;
    saveMulti: jest.Mock;
    saveMultiEntity: jest.Mock;
    deleteMulti: jest.Mock;
  };
  let eventEmitter: { emit: jest.Mock };
  let dataSource: { transaction: jest.Mock };

  const mockJwtPayload: JwtPayload = {
    id: '1',
    email: 'admin@example.com',
    role: UserRoleEnum.SUPER_ADMIN,
    status: UserStatusEnum.ACTIVE,
  };

  const mockDevice = {
    id: 'dev-1',
    userId: '2',
    name: 'device 1',
    token: 'token-1',
    status: 'OFFLINE',
  };

  const deviceId = 'dev-1';

  beforeEach(async () => {
    const pipelineMock = {
      del: jest.fn().mockReturnThis(),
      hset: jest.fn<RedisPipelineMock, [string, Record<string, unknown>]>().mockReturnThis(),
      hexpire: jest.fn().mockReturnThis(),
      expire: jest.fn<RedisPipelineMock, [string, number]>().mockReturnThis(),
      setex: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
      lrange: jest.fn<RedisPipelineMock, [string, number, number]>(),
      ltrim: jest.fn<RedisPipelineMock, [string, number, number]>(),
    };

    telemetryRepository = { find: jest.fn() };

    deviceLatestMetricRepository = {
      find: jest.fn(),
      createQueryBuilder: jest.fn(),
    };

    redisService = {
      get: jest.fn<Promise<string | null>, [string]>(),
      set: jest.fn<Promise<unknown>, [string, string, ...unknown[]]>(),
      del: jest.fn<Promise<unknown>, [string]>(),
      hgetex: jest.fn<Promise<unknown>, [string, string, number]>(),
      hsetex: jest.fn<Promise<unknown>, [string, string, number, Record<string, unknown>]>(),
      hgetallEx: jest.fn<Promise<Record<string, unknown>>, [string, number]>(),
      redisClient: {
        hdel: jest.fn<Promise<unknown>, [string, ...string[]]>(),
        eval: jest.fn<Promise<unknown>, [string, number, ...unknown[]]>(),
        hset: jest.fn<Promise<unknown>, [string, Record<string, unknown>]>(),
        hgetall: jest.fn<Promise<Record<string, unknown>>, [string]>(),
        expiretime: jest.fn<Promise<number>, [string]>(),
        pipeline: jest.fn<RedisPipelineMock, []>().mockReturnValue(pipelineMock),
      },
      redisTlClient: {
        hdel: jest.fn<Promise<unknown>, [string, ...string[]]>(),
        eval: jest.fn<Promise<unknown>, [string, number, ...unknown[]]>(),
        checkTelemetryLimit: jest.fn<Promise<number>, [string, ...(string | number)[]]>(),
        hset: jest.fn<Promise<unknown>, [string, Record<string, unknown>]>(),
        hgetall: jest.fn<Promise<Record<string, unknown>>, [string]>(),
        expiretime: jest.fn<Promise<number>, [string]>(),
        pipeline: jest.fn<RedisPipelineMock, []>().mockReturnValue(pipelineMock),
        del: jest.fn<Promise<unknown>, [string]>(),
        defineCommand: jest.fn<void, [string, { lua: string; numberOfKeys: number }]>(),
      },
      publish: jest.fn<Promise<unknown>, [string, string]>(),
    };

    deviceService = {
      validateDeviceOwnership: jest.fn().mockResolvedValue(mockDevice),
      getDeviceOwners: jest.fn().mockResolvedValue(['user-1']),
    };

    ruleService = {
      checkThresholdAndProcess: jest.fn().mockResolvedValue(undefined),
      checkDeleteThreshold: jest.fn().mockResolvedValue(undefined),
    };

    telemetryBatchService = {
      saveData: jest.fn().mockResolvedValue(undefined),
      getDataInQueue: jest.fn().mockResolvedValue({}),
    };

    deviceLatestMetricCacheService = {
      getMulti: jest.fn().mockResolvedValue({ data: {}, rest: [] }),
      saveMulti: jest.fn().mockResolvedValue(undefined),
      saveMultiEntity: jest.fn().mockResolvedValue(undefined),
      deleteMulti: jest.fn().mockResolvedValue(undefined),
    };

    eventEmitter = { emit: jest.fn() };
    dataSource = { transaction: jest.fn() };

    module = await Test.createTestingModule({
      providers: [
        TelemetryService,
        { provide: getRepositoryToken(Telemetry), useValue: telemetryRepository },
        { provide: getRepositoryToken(DeviceLatestMetric), useValue: deviceLatestMetricRepository },
        { provide: RedisService, useValue: redisService },
        { provide: DeviceService, useValue: deviceService },
        { provide: RuleService, useValue: ruleService },
        { provide: TelemetryBatchService, useValue: telemetryBatchService },
        { provide: DeviceLatestMetricCacheService, useValue: deviceLatestMetricCacheService },
        { provide: EventEmitter2, useValue: eventEmitter },
        { provide: DataSource, useValue: dataSource },
      ],
    }).compile();

    service = module.get<TelemetryService>(TelemetryService);

    mockSingleFlightLock.mockReset();
    mockPublishWebsocketMessage.mockReset().mockResolvedValue(undefined);
    mockProcessTelemetryRawData.mockReset().mockReturnValue('processed');
    mockCompareTelemetryData.mockReset();
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
  });

  function mockQueryBuilder(overrides: { getMany?: unknown[]; getRawMany?: unknown[] }) {
    const chain = {
      select: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      into: jest.fn().mockReturnThis(),
      values: jest.fn().mockReturnThis(),
      orUpdate: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({}),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      withDeleted: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue(overrides.getMany ?? []),
      getRawMany: jest.fn().mockResolvedValue(overrides.getRawMany ?? []),
    };
    deviceLatestMetricRepository.createQueryBuilder.mockReturnValue(chain);
    return chain;
  }

  function mockSingleFlightSuccess() {
    mockSingleFlightLock.mockImplementation(
      async (
        _rs: RedisService,
        _key: string,
        cb: () => Promise<boolean>,
      ): Promise<{ status: string; data?: boolean }> => {
        const data = await cb();
        return { status: 'ok', data };
      },
    );
  }

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // =========================================================
  // onApplicationBootstrap
  // =========================================================
  describe('onApplicationBootstrap', () => {
    it('should register checkTelemetryLimit lua command on redisTlClient', () => {
      service.onApplicationBootstrap();

      expect(redisService.redisTlClient.defineCommand).toHaveBeenCalledWith('checkTelemetryLimit', {
        lua: expect.any(String) as string,
        numberOfKeys: 1,
      });
    });
  });

  // =========================================================
  // checkFieldLimitNumber
  // =========================================================
  describe('checkFieldLimitNumber', () => {
    const payload = { data: { temp: 25, humidity: 60 } };
    const HASH_KEY = RedisKey.telemetryLimit(deviceId);

    it('should return true when redis checkTelemetryLimit returns 1 (within limit)', async () => {
      redisService.redisTlClient.checkTelemetryLimit.mockResolvedValue(1);

      const result = await service.checkFieldLimitNumber(deviceId, payload);

      expect(result).toBe(true);
      expect(redisService.redisTlClient.checkTelemetryLimit).toHaveBeenCalledWith(HASH_KEY, 'temp', 'humidity');
      expect(mockSingleFlightLock).not.toHaveBeenCalled();
    });

    it('should return false when redis checkTelemetryLimit returns 0 (exceed limit)', async () => {
      redisService.redisTlClient.checkTelemetryLimit.mockResolvedValue(0);

      const result = await service.checkFieldLimitNumber(deviceId, payload);

      expect(result).toBe(false);
      expect(mockSingleFlightLock).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException after 3 retries when lock never succeeds', async () => {
      redisService.redisTlClient.checkTelemetryLimit.mockResolvedValue(2); // always cache miss
      mockSingleFlightLock.mockResolvedValue({ status: 'error' });

      await expect(service.checkFieldLimitNumber(deviceId, payload)).rejects.toThrow(
        ExceptionMessages.CHECK_FIELD_LIMIT_FAILED,
      );
      expect(redisService.redisTlClient.checkTelemetryLimit).toHaveBeenCalledTimes(3);
      expect(mockSingleFlightLock).toHaveBeenCalledTimes(3);
    });

    it('should return true when DB has no metrics and cache within limit', async () => {
      redisService.redisTlClient.checkTelemetryLimit.mockResolvedValue(2);
      mockSingleFlightSuccess();
      // getLatestTelemetryData returns {} by default from mocked cache/repo
      deviceLatestMetricCacheService.getMulti.mockResolvedValue({ data: {}, rest: [] });
      deviceLatestMetricRepository.find.mockResolvedValue([]);

      const result = await service.checkFieldLimitNumber(deviceId, payload);

      expect(result).toBe(true);
      expect(deviceLatestMetricCacheService.getMulti).toHaveBeenCalledWith(deviceId, []);
    });

    it('should return true when DB metrics + new metrics <= maxFieldNumber', async () => {
      const pipelineMock = redisService.redisTlClient.pipeline();
      redisService.redisTlClient.checkTelemetryLimit.mockResolvedValue(2);
      mockSingleFlightSuccess();
      deviceLatestMetricCacheService.getMulti.mockResolvedValue({
        data: {
          a: { timestamp: 1, value: 1 },
          b: { timestamp: 2, value: 2 },
        },
        rest: [],
      });
      deviceLatestMetricRepository.find.mockResolvedValue([]);

      const result = await service.checkFieldLimitNumber(deviceId, payload);

      expect(result).toBe(true);
      expect(redisService.redisTlClient.pipeline).toHaveBeenCalledTimes(2);
      expect(pipelineMock.hset).toHaveBeenCalledWith(HASH_KEY, {
        a: '1',
        b: '1',
        temp: '1',
        humidity: '1',
      });
      expect(pipelineMock.expire).toHaveBeenCalledWith(HASH_KEY, 3600);
      expect(pipelineMock.exec).toHaveBeenCalledTimes(1);
    });

    it('should return false when DB metrics + new metrics > maxFieldNumber', async () => {
      const pipelineMock = redisService.redisTlClient.pipeline();
      redisService.redisTlClient.checkTelemetryLimit.mockResolvedValue(2);
      mockSingleFlightSuccess();
      // 49 existing + 2 new = 51 > 50
      const data: Record<string, { timestamp: number; value: number }> = {};
      for (let i = 0; i < 49; i++) data[`k${i}`] = { timestamp: i, value: i };
      deviceLatestMetricCacheService.getMulti.mockResolvedValue({ data, rest: [] });
      deviceLatestMetricRepository.find.mockResolvedValue([]);

      const result = await service.checkFieldLimitNumber(deviceId, payload);

      expect(result).toBe(false);
      expect(redisService.redisTlClient.pipeline).toHaveBeenCalledTimes(2);
      const [, persistedMap] = pipelineMock.hset.mock.calls[0] as [string, Record<string, string>];
      expect(persistedMap).toMatchObject({ k0: '1', k48: '1' });
      expect(persistedMap).not.toHaveProperty('temp');
      expect(persistedMap).not.toHaveProperty('humidity');
      expect(pipelineMock.expire).toHaveBeenCalledWith(HASH_KEY, 3600);
      expect(pipelineMock.exec).toHaveBeenCalledTimes(1);
    });

    it('should recurse when singleFlightLock result is not ok', async () => {
      redisService.redisTlClient.checkTelemetryLimit
        .mockResolvedValueOnce(2) // first: cache miss -> lock fails
        .mockResolvedValueOnce(1); // second iteration: within limit
      mockSingleFlightLock.mockResolvedValue({ status: 'error' });

      const result = await service.checkFieldLimitNumber(deviceId, payload);

      expect(result).toBe(true);
      expect(redisService.redisTlClient.checkTelemetryLimit).toHaveBeenCalledTimes(2);
      expect(mockSingleFlightLock).toHaveBeenCalledTimes(1);
    });

    it('should continue when lock returns ok but data is undefined', async () => {
      redisService.redisTlClient.checkTelemetryLimit.mockResolvedValueOnce(2).mockResolvedValueOnce(1);
      mockSingleFlightLock.mockResolvedValue({ status: 'ok', data: undefined });

      const result = await service.checkFieldLimitNumber(deviceId, payload);

      expect(result).toBe(true);
      expect(redisService.redisTlClient.checkTelemetryLimit).toHaveBeenCalledTimes(2);
    });

    it('should use the telemetry limit hash key as the single-flight lock key', async () => {
      redisService.redisTlClient.checkTelemetryLimit.mockResolvedValue(2);
      mockSingleFlightSuccess();
      deviceLatestMetricCacheService.getMulti.mockResolvedValue({ data: {}, rest: [] });
      deviceLatestMetricRepository.find.mockResolvedValue([]);

      await service.checkFieldLimitNumber(deviceId, payload);

      expect(mockSingleFlightLock).toHaveBeenCalledWith(redisService, HASH_KEY, expect.any(Function));
    });
  });

  // =========================================================
  // deleteCacheMetrics
  // =========================================================
  describe('deleteCacheMetrics', () => {
    it('should call redisTlClient del with correct key', async () => {
      await service.deleteCacheMetrics(deviceId);
      expect(redisService.redisTlClient.del).toHaveBeenCalledWith(RedisKey.telemetryLimit(deviceId));
    });
  });

  // =========================================================
  // saveData
  // =========================================================
  describe('saveData', () => {
    const payload = { data: { temp: 25 } };
    const now = new Date();

    beforeEach(() => {
      jest.spyOn(service, 'checkFieldLimitNumber').mockResolvedValue(true);
      jest.useFakeTimers().setSystemTime(now);
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('should throw ForbiddenException when data is not object', async () => {
      await expect(
        service.saveData(deviceId, { data: 'not-object' as unknown as TelemetryBodyData }, mockJwtPayload),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('should validate ownership when currentUser provided', async () => {
      await service.saveData(deviceId, payload, mockJwtPayload);
      expect(deviceService.validateDeviceOwnership).toHaveBeenCalledWith(deviceId, mockJwtPayload);
    });

    it('should not validate ownership when currentUser not provided', async () => {
      await service.saveData(deviceId, payload);
      expect(deviceService.validateDeviceOwnership).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException when field limit exceeded (with currentUser)', async () => {
      jest.spyOn(service, 'checkFieldLimitNumber').mockResolvedValue(false);

      await expect(service.saveData(deviceId, payload, mockJwtPayload)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('should silently return when limit exceeded and no currentUser', async () => {
      jest.spyOn(service, 'checkFieldLimitNumber').mockResolvedValue(false);

      await expect(service.saveData(deviceId, payload)).resolves.toBeUndefined();
      expect(telemetryBatchService.saveData).not.toHaveBeenCalled();
    });

    it('should save data, publish WS, check rule, save cache on success', async () => {
      await service.saveData(deviceId, payload, mockJwtPayload);

      expect(telemetryBatchService.saveData).toHaveBeenCalledWith(deviceId, payload.data, now, true);

      expect(mockPublishWebsocketMessage).toHaveBeenCalledWith(redisService, 'TELEMETRY', {
        topics: ['user-1'],
        payload: {
          deviceId,
          scope: TelemetryScopeEnum.TELEMETRY,
          action: 'UPDATE',
          data: payload.data,
          timestamp: expect.any(Number) as number,
        },
      });

      expect(ruleService.checkThresholdAndProcess).toHaveBeenCalledWith(
        deviceId,
        TelemetryScopeEnum.TELEMETRY,
        'temp',
        25,
      );

      expect(deviceLatestMetricCacheService.saveMulti).toHaveBeenCalledWith(deviceId, {
        temp: { timestamp: now.getTime(), value: 25 },
      });
    });

    it('should pass shouldThrow=false when currentUser not provided', async () => {
      await service.saveData(deviceId, payload);
      expect(telemetryBatchService.saveData).toHaveBeenCalledWith(deviceId, payload.data, now, false);
    });

    it('should not throw when ruleService.checkThresholdAndProcess fails', async () => {
      ruleService.checkThresholdAndProcess.mockRejectedValueOnce(new Error('rule error'));

      await expect(service.saveData(deviceId, payload, mockJwtPayload)).resolves.toBeUndefined();
      expect(deviceLatestMetricCacheService.saveMulti).toHaveBeenCalled();
    });
  });

  // =========================================================
  // getLatestTelemetryData
  // =========================================================
  describe('getLatestTelemetryData', () => {
    it('should validate ownership when currentUser provided', async () => {
      deviceLatestMetricCacheService.getMulti.mockResolvedValue({ data: {}, rest: [] });
      deviceLatestMetricRepository.find.mockResolvedValue([]);

      await service.getLatestTelemetryData(deviceId, [], mockJwtPayload);

      expect(deviceService.validateDeviceOwnership).toHaveBeenCalledWith(deviceId, mockJwtPayload);
    });

    it('should return cached data when all metrics cached', async () => {
      const cached = { temp: { timestamp: 1000, value: 25 } };
      deviceLatestMetricCacheService.getMulti.mockResolvedValue({ data: cached, rest: [] });
      deviceLatestMetricRepository.find.mockResolvedValue([]);

      const result = await service.getLatestTelemetryData(deviceId, ['temp']);

      expect(result).toEqual(cached);
      expect(deviceLatestMetricCacheService.saveMultiEntity).toHaveBeenCalledWith([]);
    });

    it('should remove cached key when deletedAt >= cached timestamp', async () => {
      const cached = { temp: { timestamp: 1000, value: 25 } };
      deviceLatestMetricCacheService.getMulti.mockResolvedValue({ data: cached, rest: ['temp'] });
      deviceLatestMetricRepository.find.mockResolvedValue([
        { metricName: 'temp', deletedAt: new Date(2000), timestamp: new Date(1500) },
      ]);

      const result = await service.getLatestTelemetryData(deviceId, ['temp']);

      expect(result).toEqual({});
    });

    it('should add non-cached existing metric to result and cache it', async () => {
      deviceLatestMetricCacheService.getMulti.mockResolvedValue({ data: {}, rest: ['humidity'] });
      const raw = {
        metricName: 'humidity',
        deletedAt: null,
        timestamp: new Date(1500),
      };
      deviceLatestMetricRepository.find.mockResolvedValue([raw]);
      mockProcessTelemetryRawData.mockReturnValue(60);

      const result = await service.getLatestTelemetryData(deviceId, ['humidity']);

      expect(result).toEqual({ humidity: { timestamp: 1500, value: 60 } });
      expect(deviceLatestMetricCacheService.saveMultiEntity).toHaveBeenCalledWith([raw]);
    });

    it('should query DB with filterKeys when metricNames and restKeys present', async () => {
      deviceLatestMetricCacheService.getMulti.mockResolvedValue({ data: {}, rest: ['humidity'] });
      deviceLatestMetricRepository.find.mockResolvedValue([]);

      await service.getLatestTelemetryData(deviceId, ['temp', 'humidity']);

      expect(deviceLatestMetricRepository.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ deviceId }) as unknown,
          withDeleted: true,
        }),
      );
    });
  });

  // =========================================================
  // getTelemetryHistory
  // =========================================================
  describe('getTelemetryHistory', () => {
    const baseQuery: GetTelemetryHistoryDto = {
      startTs: 1000,
      endTs: 2000,
      metricName: ['temp'],
    };

    it('should throw ForbiddenException when startTs >= endTs', async () => {
      await expect(
        service.getTelemetryHistory(mockJwtPayload, { ...baseQuery, startTs: 2000, endTs: 1000 }, deviceId),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('should throw ForbiddenException when startTs == endTs', async () => {
      await expect(
        service.getTelemetryHistory(mockJwtPayload, { ...baseQuery, startTs: 1000, endTs: 1000 }, deviceId),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('should validate ownership', async () => {
      mockQueryBuilder({ getMany: [] });

      await service.getTelemetryHistory(mockJwtPayload, baseQuery, deviceId);

      expect(deviceService.validateDeviceOwnership).toHaveBeenCalledWith(deviceId, mockJwtPayload);
    });

    it('should return {} when no metrics in device', async () => {
      mockQueryBuilder({ getMany: [] });

      const result = await service.getTelemetryHistory(mockJwtPayload, baseQuery, deviceId);

      expect(result).toEqual({});
    });

    it('should merge queue + DB data, filter by deletedAt, sort ASC', async () => {
      const deletedAt = new Date(1500);
      mockQueryBuilder({
        getMany: [{ metricName: 'temp', lastDeletedAt: deletedAt }],
      });
      telemetryBatchService.getDataInQueue.mockResolvedValue({
        temp: [{ timestamp: 1200, value: 20 }],
      });
      telemetryRepository.find.mockResolvedValue([
        // older than deletedAt -> filtered out
        { metricName: 'temp', timestamp: new Date(1400), valueType: 'number', value: '22' },
        // newer than deletedAt -> kept
        { metricName: 'temp', timestamp: new Date(1600), valueType: 'number', value: '23' },
      ]);
      mockProcessTelemetryRawData.mockReturnValue(23);

      const result = await service.getTelemetryHistory(
        mockJwtPayload,
        { ...baseQuery, orderBy: OrderByEnum.ASC },
        deviceId,
      );

      expect(result.temp).toHaveLength(2);
      expect(result.temp[0].timestamp).toBe(1200);
      expect(result.temp[1].timestamp).toBe(1600);
    });

    it('should sort DESC when orderBy is DESC', async () => {
      mockQueryBuilder({ getMany: [{ metricName: 'temp' }] });
      telemetryBatchService.getDataInQueue.mockResolvedValue({
        temp: [
          { timestamp: 1200, value: 20 },
          { timestamp: 1700, value: 27 },
        ],
      });
      telemetryRepository.find.mockResolvedValue([]);

      const result = await service.getTelemetryHistory(
        mockJwtPayload,
        { ...baseQuery, orderBy: OrderByEnum.DESC },
        deviceId,
      );

      expect(result.temp[0].timestamp).toBe(1700);
      expect(result.temp[1].timestamp).toBe(1200);
    });

    it('should use default ASC when orderBy not provided', async () => {
      mockQueryBuilder({ getMany: [{ metricName: 'temp' }] });
      telemetryBatchService.getDataInQueue.mockResolvedValue({
        temp: [
          { timestamp: 1700, value: 27 },
          { timestamp: 1200, value: 20 },
        ],
      });
      telemetryRepository.find.mockResolvedValue([]);

      const result = await service.getTelemetryHistory(mockJwtPayload, baseQuery, deviceId);

      expect(result.temp[0].timestamp).toBe(1200);
    });
  });

  // =========================================================
  // deleteTelemetryData
  // =========================================================
  describe('deleteTelemetryData', () => {
    const metricNames = ['temp', 'humidity'];

    beforeEach(() => {
      dataSource.transaction.mockImplementation(
        async (cb: (manager: MockTransactionManager) => Promise<unknown>): Promise<unknown> => {
          const manager: MockTransactionManager = {
            query: jest.fn().mockResolvedValue(undefined),
            count: jest.fn().mockResolvedValue(0),
            save: jest.fn(),
            createQueryBuilder: jest.fn().mockReturnValue(mockQueryBuilder({})),
            update: jest.fn().mockResolvedValue(undefined),
          };
          return cb(manager);
        },
      );
    });

    it('should validate ownership', async () => {
      mockQueryBuilder({ getRawMany: [] });
      deviceLatestMetricCacheService.getMulti.mockResolvedValue({ data: {}, rest: [] });

      await service.deleteTelemetryData(mockJwtPayload, deviceId, metricNames);

      expect(deviceService.validateDeviceOwnership).toHaveBeenCalledWith(deviceId, mockJwtPayload);
    });

    it('should delete cache metrics first', async () => {
      mockQueryBuilder({ getRawMany: [] });
      deviceLatestMetricCacheService.getMulti.mockResolvedValue({ data: {}, rest: [] });

      await service.deleteTelemetryData(mockJwtPayload, deviceId, metricNames);

      expect(redisService.redisTlClient.del).toHaveBeenCalledWith(RedisKey.telemetryLimit(deviceId));
    });

    it('should update old metrics and insert new deleted metrics in transaction', async () => {
      mockQueryBuilder({ getRawMany: [{ metricName: 'temp' }] });
      deviceLatestMetricCacheService.getMulti.mockResolvedValue({
        data: { humidity: { timestamp: 1000, value: 60 } },
        rest: [],
      });

      await service.deleteTelemetryData(mockJwtPayload, deviceId, metricNames);

      expect(dataSource.transaction).toHaveBeenCalled();
      expect(ruleService.checkDeleteThreshold).toHaveBeenCalledWith(deviceId, TelemetryScopeEnum.TELEMETRY, [
        'temp',
        'humidity',
      ]);
      expect(deviceLatestMetricCacheService.deleteMulti).toHaveBeenCalledWith(deviceId, ['temp', 'humidity']);
      expect(mockPublishWebsocketMessage).toHaveBeenCalledWith(redisService, 'TELEMETRY', {
        topics: ['user-1'],
        payload: {
          deviceId,
          scope: TelemetryScopeEnum.TELEMETRY,
          action: 'DELETE',
          data: ['temp', 'humidity'],
          timestamp: expect.any(Number) as number,
        },
      });
    });

    it('should skip update when no old metrics and skip insert when no new metrics', async () => {
      mockQueryBuilder({ getRawMany: [] });
      deviceLatestMetricCacheService.getMulti.mockResolvedValue({ data: {}, rest: [] });

      await service.deleteTelemetryData(mockJwtPayload, deviceId, metricNames);

      expect(dataSource.transaction).toHaveBeenCalled();
      expect(ruleService.checkDeleteThreshold).toHaveBeenCalledWith(deviceId, TelemetryScopeEnum.TELEMETRY, []);
    });
  });

  // =========================================================
  // compareWithValue
  // =========================================================
  describe('compareWithValue', () => {
    it('should return false when no latest telemetry data', async () => {
      jest.spyOn(service, 'getLatestTelemetryData').mockResolvedValue({});

      const result = await service.compareWithValue(deviceId, 'temp', CompareOperatorEnum.GT, 30);

      expect(result).toBe(false);
    });

    it('should return false when metric missing in latest data', async () => {
      jest.spyOn(service, 'getLatestTelemetryData').mockResolvedValue({
        humidity: { timestamp: 1000, value: 60 },
      });

      const result = await service.compareWithValue(deviceId, 'temp', CompareOperatorEnum.GT, 30);

      expect(result).toBe(false);
    });

    it('should delegate to compareTelemetryData with latest value', async () => {
      jest.spyOn(service, 'getLatestTelemetryData').mockResolvedValue({
        temp: { timestamp: 1000, value: 25 },
      });
      mockCompareTelemetryData.mockReturnValue(true);

      const result = await service.compareWithValue(deviceId, 'temp', CompareOperatorEnum.GT, 20);

      expect(mockCompareTelemetryData).toHaveBeenCalledWith(25, 20, CompareOperatorEnum.GT);
      expect(result).toBe(true);
    });

    it('should return false when comparison fails', async () => {
      jest.spyOn(service, 'getLatestTelemetryData').mockResolvedValue({
        temp: { timestamp: 1000, value: 25 },
      });
      mockCompareTelemetryData.mockReturnValue(false);

      const result = await service.compareWithValue(deviceId, 'temp', CompareOperatorEnum.LT, 20);

      expect(result).toBe(false);
    });
  });
});
