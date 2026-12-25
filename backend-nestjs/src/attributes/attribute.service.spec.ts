import { JwtPayload } from '@/auth/constants/auth.data';
import { DeviceService } from '@/devices/device.service';
import { RedisPipelineMock, RedisServiceMock } from '@/redis/constants/redis.data.mock';
import { RedisService } from '@/redis/redis.service';
import { RuleService } from '@/rules/rule.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { AttributeScopeToWsChanel } from '@/shared/data/common.data';
import { MockTransactionManager } from '@/shared/data/common.data.mock';
import { CompareOperatorEnum } from '@/shared/data/common.enum';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { UserRoleEnum, UserStatusEnum } from '@/users/constants/user.data';
import { WebsocketPayload } from '@/worker/websockets/constants/websocket.data';
import { BadGatewayException, BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AttributeService } from './attribute.service';
import { AttributeScopeEnum } from './constants/attribute.data';
import { Attribute } from './entities/attribute.entity';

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
const mockUpdateSharedAttributes = jest.fn<void, [EventEmitter2, string, Record<string, unknown>]>();
const mockGetDataType = jest.fn<string, [unknown]>();
const mockCompareTelemetryData = jest.fn<boolean, [unknown, unknown, CompareOperatorEnum]>();

type RedisServiceMock1 = RedisServiceMock & {
  redisClient: {
    hdel: jest.Mock<Promise<unknown>, [string, ...string[]]>;
    eval: jest.Mock<Promise<unknown>, [string, number, ...unknown[]]>;
    checkTelemetryLimit: jest.Mock<Promise<number>, [string, ...(string | number)[]]>;
    hset: jest.Mock<Promise<unknown>, [string, Record<string, unknown>]>;
    hgetall: jest.Mock<Promise<Record<string, unknown>>, [string]>;
    expiretime: jest.Mock<Promise<number>, [string]>;
    pipeline: jest.Mock<RedisPipelineMock, []>;
  };
};

jest.mock('@/shared/utils/distributed-lock.util', () => ({
  singleFlightLock: (rs: RedisService, key: string, cb: () => Promise<boolean>) => mockSingleFlightLock(rs, key, cb),
}));

jest.mock('@/shared/utils/websocket.ultil', () => ({
  publishWebsocketMessage: (rs: RedisService, channel: string, payload: WebsocketPayload) =>
    mockPublishWebsocketMessage(rs, channel, payload),
}));

jest.mock('@/shared/utils/mqtt.util', () => ({
  MqttPublish: {
    updateSharedAttributes: (emitter: EventEmitter2, token: string, data: Record<string, unknown>) =>
      mockUpdateSharedAttributes(emitter, token, data),
  },
}));

jest.mock('@/shared/utils/common.util', () => ({
  getDataType: (value: unknown) => mockGetDataType(value),
}));

jest.mock('@/shared/utils/compare.util', () => ({
  compareTelemetryData: (a: unknown, b: unknown, op: CompareOperatorEnum) => mockCompareTelemetryData(a, b, op),
}));

describe('AttributeService', () => {
  let service: AttributeService;
  let module: TestingModule;

  let attributeRepository: {
    find: jest.Mock;
    findOne: jest.Mock;
    delete: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let redisService: RedisServiceMock1;
  let deviceService: {
    validateDeviceOwnership: jest.Mock;
    validateAndGetDevice: jest.Mock;
    getDeviceOwners: jest.Mock;
  };
  let ruleService: {
    checkThresholdAndProcess: jest.Mock;
    checkDeleteThreshold: jest.Mock;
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
  const scope = AttributeScopeEnum.SHARED;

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

    attributeRepository = {
      find: jest.fn(),
      findOne: jest.fn(),
      delete: jest.fn(),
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
        checkTelemetryLimit: jest.fn<Promise<number>, [string, ...(string | number)[]]>(),
        eval: jest.fn<Promise<unknown>, [string, number, ...unknown[]]>(),
        hset: jest.fn<Promise<unknown>, [string, Record<string, unknown>]>(),
        hgetall: jest.fn<Promise<Record<string, unknown>>, [string]>(),
        expiretime: jest.fn<Promise<number>, [string]>(),
        pipeline: jest.fn<RedisPipelineMock, []>().mockReturnValue(pipelineMock),
      },
      publish: jest.fn<Promise<unknown>, [string, string]>(),
    };

    deviceService = {
      validateDeviceOwnership: jest.fn().mockResolvedValue(mockDevice),
      validateAndGetDevice: jest.fn().mockResolvedValue(mockDevice),
      getDeviceOwners: jest.fn().mockResolvedValue(['user-1']),
    };

    ruleService = {
      checkThresholdAndProcess: jest.fn().mockResolvedValue(undefined),
      checkDeleteThreshold: jest.fn().mockResolvedValue(undefined),
    };

    eventEmitter = { emit: jest.fn() };
    dataSource = { transaction: jest.fn() };

    module = await Test.createTestingModule({
      providers: [
        AttributeService,
        { provide: getRepositoryToken(Attribute), useValue: attributeRepository },
        { provide: RedisService, useValue: redisService },
        { provide: DeviceService, useValue: deviceService },
        { provide: RuleService, useValue: ruleService },
        { provide: EventEmitter2, useValue: eventEmitter },
        { provide: DataSource, useValue: dataSource },
      ],
    }).compile();

    service = module.get<AttributeService>(AttributeService);

    mockSingleFlightLock.mockReset();
    mockPublishWebsocketMessage.mockReset().mockResolvedValue(undefined);
    mockUpdateSharedAttributes.mockReset();
    mockGetDataType.mockReset().mockReturnValue('string');
    mockCompareTelemetryData.mockReset();
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
  });

  function mockQueryBuilder(overrides: { getRawMany?: unknown[]; getOne?: unknown }) {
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
      getRawMany: jest.fn().mockResolvedValue(overrides.getRawMany ?? []),
      getOne: jest.fn().mockResolvedValue(overrides.getOne),
    };
    attributeRepository.createQueryBuilder.mockReturnValue(chain);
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
  // checkFieldLimitNumber
  // =========================================================
  describe('checkFieldLimitNumber', () => {
    const payload = { data: { temp: 25, humidity: 60 } };
    const HASH_KEY = RedisKey.attributeLimit(deviceId, scope);

    it('should return true when redis checkTelemetryLimit returns 1 (within limit)', async () => {
      redisService.redisClient.checkTelemetryLimit.mockResolvedValue(1);

      const result = await service.checkFieldLimitNumber(deviceId, scope, payload);

      expect(result).toBe(true);
      expect(redisService.redisClient.checkTelemetryLimit).toHaveBeenCalledWith(HASH_KEY, 'temp', 'humidity');
      expect(mockSingleFlightLock).not.toHaveBeenCalled();
    });

    it('should return false when redis checkTelemetryLimit returns 0 (exceed limit)', async () => {
      redisService.redisClient.checkTelemetryLimit.mockResolvedValue(0);

      const result = await service.checkFieldLimitNumber(deviceId, scope, payload);

      expect(result).toBe(false);
    });

    it('should throw BadRequestException when retry exhausted (cache miss with failing lock)', async () => {
      redisService.redisClient.checkTelemetryLimit.mockResolvedValue(2); // always cache miss
      mockSingleFlightLock.mockResolvedValue({ status: 'error' }); // never ok

      await expect(service.checkFieldLimitNumber(deviceId, scope, payload)).rejects.toThrow(
        ExceptionMessages.CHECK_FIELD_LIMIT_FAILED,
      );

      expect(redisService.redisClient.checkTelemetryLimit).toHaveBeenCalledTimes(3);
      expect(mockSingleFlightLock).toHaveBeenCalledTimes(3);
    });

    it('should return true when DB metrics + new metrics <= maxFieldNumber', async () => {
      const pipelineMock = redisService.redisClient.pipeline();
      redisService.redisClient.checkTelemetryLimit.mockResolvedValue(2);
      mockSingleFlightSuccess();
      const existing = [{ key: 'a' }, { key: 'b' }]; // +2 new = 4 <= 30
      mockQueryBuilder({ getRawMany: existing });

      const result = await service.checkFieldLimitNumber(deviceId, scope, payload);

      expect(result).toBe(true);
      expect(redisService.redisClient.pipeline).toHaveBeenCalledTimes(2);
      expect(pipelineMock.hset).toHaveBeenCalledWith(HASH_KEY, {
        a: '1',
        b: '1',
        temp: '1',
        humidity: '1',
      });
      expect(pipelineMock.expire).toHaveBeenCalledWith(HASH_KEY, 3600);
      expect(pipelineMock.exec).toHaveBeenCalled();
    });

    it('should return false when DB metrics + new metrics > maxFieldNumber', async () => {
      redisService.redisClient.checkTelemetryLimit.mockResolvedValue(2);
      mockSingleFlightSuccess();
      // 29 existing + 2 new = 31 > 30
      const existing = Array.from({ length: 29 }, (_, i) => ({ key: `k${i}` }));
      mockQueryBuilder({ getRawMany: existing });

      const result = await service.checkFieldLimitNumber(deviceId, scope, payload);

      expect(result).toBe(false);
      const pipelineMock = redisService.redisClient.pipeline();
      expect(pipelineMock.hset).toHaveBeenCalledWith(HASH_KEY, expect.objectContaining({ k0: '1', k28: '1' }));
      const [, persistedMap] = pipelineMock.hset.mock.calls[0] as [string, Record<string, string>];
      expect(persistedMap).not.toHaveProperty('temp');
      expect(persistedMap).not.toHaveProperty('humidity');
      expect(pipelineMock.expire).toHaveBeenCalledWith(HASH_KEY, 3600);
      expect(pipelineMock.exec).toHaveBeenCalled();
    });

    it('should recurse when singleFlightLock result is not ok', async () => {
      redisService.redisClient.checkTelemetryLimit
        .mockResolvedValueOnce(2) // first: cache miss -> lock fails
        .mockResolvedValueOnce(1); // second iteration: within limit
      mockSingleFlightLock.mockResolvedValue({ status: 'error' });

      const result = await service.checkFieldLimitNumber(deviceId, scope, payload);

      expect(result).toBe(true);
      expect(redisService.redisClient.checkTelemetryLimit).toHaveBeenCalledTimes(2);
      expect(mockSingleFlightLock).toHaveBeenCalledTimes(1);
    });

    it('should continue when lock succeeds but data is undefined', async () => {
      redisService.redisClient.checkTelemetryLimit.mockResolvedValueOnce(2).mockResolvedValueOnce(1);
      mockSingleFlightLock.mockResolvedValue({ status: 'ok', data: undefined });

      const result = await service.checkFieldLimitNumber(deviceId, scope, payload);

      expect(result).toBe(true);
      expect(redisService.redisClient.checkTelemetryLimit).toHaveBeenCalledTimes(2);
    });

    it('should recurse when lock returns ok but callback was not executed (not producer)', async () => {
      redisService.redisClient.checkTelemetryLimit.mockResolvedValueOnce(2).mockResolvedValueOnce(1);
      mockSingleFlightLock.mockResolvedValue({ status: 'ok', data: true });

      const result = await service.checkFieldLimitNumber(deviceId, scope, payload);

      expect(result).toBe(true);
      expect(redisService.redisClient.checkTelemetryLimit).toHaveBeenCalledTimes(2);
      expect(mockSingleFlightLock).toHaveBeenCalledTimes(1);
    });

    it('should pass merged metric keys to singleFlightLock key = attributeLimit hash key', async () => {
      redisService.redisClient.checkTelemetryLimit.mockResolvedValue(2);
      mockSingleFlightSuccess();
      mockQueryBuilder({ getRawMany: [{ key: 'a' }] });

      await service.checkFieldLimitNumber(deviceId, scope, payload);

      expect(mockSingleFlightLock).toHaveBeenCalledWith(redisService, HASH_KEY, expect.any(Function));
    });
  });

  // =========================================================
  // saveAttribute
  // =========================================================
  describe('saveAttribute', () => {
    const payload = { data: { temp: 25 } };

    beforeEach(() => {
      jest.spyOn(service, 'checkFieldLimitNumber').mockResolvedValue(true);
      mockGetDataType.mockReturnValue('number');
      dataSource.transaction.mockImplementation(
        async (cb: (manager: MockTransactionManager) => Promise<unknown>): Promise<unknown> => {
          const manager: MockTransactionManager = {
            query: jest.fn().mockResolvedValue(undefined),
            count: jest.fn().mockResolvedValue(0),
            save: jest.fn(),
            update: jest.fn(),
            createQueryBuilder: jest.fn().mockReturnValue(mockQueryBuilder({})),
          };
          return cb(manager);
        },
      );
    });

    it('should throw BadRequestException when field limit exceeded (with currentUser)', async () => {
      jest.spyOn(service, 'checkFieldLimitNumber').mockResolvedValue(false);

      await expect(service.saveAttribute(deviceId, scope, payload, mockJwtPayload)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('should silently return when limit exceeded and no currentUser (device flow)', async () => {
      jest.spyOn(service, 'checkFieldLimitNumber').mockResolvedValue(false);

      await expect(service.saveAttribute(deviceId, scope, payload)).resolves.toBeUndefined();
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('should return early when data is empty', async () => {
      await service.saveAttribute(deviceId, scope, { data: {} }, mockJwtPayload);

      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('should save attributes in transaction and publish WS + MQTT + rule check', async () => {
      await service.saveAttribute(deviceId, scope, payload, mockJwtPayload);

      expect(dataSource.transaction).toHaveBeenCalled();
      expect(mockPublishWebsocketMessage).toHaveBeenCalledWith(
        redisService,
        AttributeScopeToWsChanel[scope],
        expect.objectContaining({ topics: ['user-1'] }),
      );
      expect(mockUpdateSharedAttributes).toHaveBeenCalledWith(eventEmitter, mockDevice.token, payload.data);
      expect(ruleService.checkThresholdAndProcess).toHaveBeenCalledWith(deviceId, scope, 'temp', 25);
    });

    it('should publish WS message with correct action UPDATE and payload data', async () => {
      await service.saveAttribute(deviceId, scope, payload, mockJwtPayload);

      const [, , wsMessage] = mockPublishWebsocketMessage.mock.calls[0];
      expect(wsMessage.payload).toEqual(
        expect.objectContaining({
          deviceId,
          scope,
          action: 'UPDATE',
          data: payload.data,
        }),
      );
      expect(typeof wsMessage.payload.timestamp).toBe('number');
    });

    it('should NOT publish MQTT when scope is not SHARED', async () => {
      const otherScope = AttributeScopeEnum.CLIENT;
      await service.saveAttribute(deviceId, otherScope, payload, mockJwtPayload);

      expect(mockUpdateSharedAttributes).not.toHaveBeenCalled();
    });

    it('should delete cache + throw BadGatewayException when transaction fails', async () => {
      dataSource.transaction.mockRejectedValueOnce(new Error('db down'));

      await expect(service.saveAttribute(deviceId, scope, payload, mockJwtPayload)).rejects.toBeInstanceOf(
        BadGatewayException,
      );
      expect(redisService.del).toHaveBeenCalledWith(RedisKey.attributeLimit(deviceId, scope));
    });

    it('should not throw when ruleService.checkThresholdAndProcess fails (error is swallowed)', async () => {
      ruleService.checkThresholdAndProcess.mockRejectedValueOnce(new Error('rule error'));

      await expect(service.saveAttribute(deviceId, scope, payload, mockJwtPayload)).resolves.toBeUndefined();
    });

    it('should call rule check for each metric in payload', async () => {
      await service.saveAttribute(deviceId, scope, { data: { temp: 25, humidity: 60 } }, mockJwtPayload);

      expect(ruleService.checkThresholdAndProcess).toHaveBeenCalledTimes(2);
      expect(ruleService.checkThresholdAndProcess).toHaveBeenCalledWith(deviceId, scope, 'temp', 25);
      expect(ruleService.checkThresholdAndProcess).toHaveBeenCalledWith(deviceId, scope, 'humidity', 60);
    });

    it('should use validateDeviceOwnership when currentUser provided', async () => {
      await service.saveAttribute(deviceId, scope, payload, mockJwtPayload);
      expect(deviceService.validateDeviceOwnership).toHaveBeenCalledWith(deviceId, mockJwtPayload);
      expect(deviceService.validateAndGetDevice).not.toHaveBeenCalled();
    });

    it('should use validateAndGetDevice when currentUser not provided', async () => {
      await service.saveAttribute(deviceId, scope, payload);
      expect(deviceService.validateAndGetDevice).toHaveBeenCalledWith(deviceId);
      expect(deviceService.validateDeviceOwnership).not.toHaveBeenCalled();
    });
  });

  // =========================================================
  // getAttribute
  // =========================================================
  describe('getAttribute', () => {
    it('should validate ownership when currentUser provided', async () => {
      attributeRepository.find.mockResolvedValue([]);

      await service.getAttribute(deviceId, [], scope, mockJwtPayload);

      expect(deviceService.validateDeviceOwnership).toHaveBeenCalledWith(deviceId, mockJwtPayload);
    });

    it('should not validate ownership when currentUser is not provided', async () => {
      attributeRepository.find.mockResolvedValue([]);

      await service.getAttribute(deviceId, [], scope);

      expect(deviceService.validateDeviceOwnership).not.toHaveBeenCalled();
    });

    it('should return formatted map of attributes', async () => {
      const now = new Date();
      attributeRepository.find.mockResolvedValue([
        { key: 'temp', value: 25, updatedAt: now, createdAt: now },
        { key: 'humidity', value: 60, updatedAt: null, createdAt: now },
      ]);

      const result = await service.getAttribute(deviceId, [], scope);

      expect(result).toEqual({
        temp: { value: 25, timestamp: now.getTime() },
        humidity: { value: 60, timestamp: now.getTime() },
      });
    });

    it('should return empty object when no results', async () => {
      attributeRepository.find.mockResolvedValue([]);

      const result = await service.getAttribute(deviceId, [], scope);

      expect(result).toEqual({});
    });

    it('should filter by metricNames when provided', async () => {
      attributeRepository.find.mockResolvedValue([]);

      await service.getAttribute(deviceId, ['temp'], scope);

      expect(attributeRepository.find).toHaveBeenCalledWith({
        where: { deviceId, scope, key: expect.anything() as unknown },
      });
    });

    it('should not include key filter when metricNames is empty', async () => {
      attributeRepository.find.mockResolvedValue([]);

      await service.getAttribute(deviceId, [], scope);

      const [findOptions] = attributeRepository.find.mock.calls[0] as [{ where: Record<string, unknown> }];
      expect(findOptions.where).toEqual({ deviceId, scope });
      expect(findOptions.where).not.toHaveProperty('key');
    });
  });

  // =========================================================
  // deleteAttribute
  // =========================================================
  describe('deleteAttribute', () => {
    const query = { metricName: ['temp', 'humidity'] };

    it('should return false when no matching keys found', async () => {
      mockQueryBuilder({ getRawMany: [] });

      const result = await service.deleteAttribute(query, mockJwtPayload, deviceId, scope);

      expect(result).toBe(false);
      expect(attributeRepository.delete).not.toHaveBeenCalled();
    });

    it('should delete, publish WS, check threshold, and clear cache on success', async () => {
      mockQueryBuilder({ getRawMany: [{ key: 'temp' }] });
      attributeRepository.delete.mockResolvedValue({ affected: 1 });

      const result = await service.deleteAttribute(query, mockJwtPayload, deviceId, scope);

      expect(result).toBe(true);
      expect(attributeRepository.delete).toHaveBeenCalledWith({
        deviceId,
        scope,
        key: expect.anything() as unknown,
      });
      expect(mockPublishWebsocketMessage).toHaveBeenCalled();
      expect(ruleService.checkDeleteThreshold).toHaveBeenCalledWith(deviceId, scope, query.metricName);
      expect(redisService.del).toHaveBeenCalledWith(RedisKey.attributeLimit(deviceId, scope));
    });

    it('should publish WS message with DELETE action and existing keys', async () => {
      mockQueryBuilder({ getRawMany: [{ key: 'temp' }] });
      attributeRepository.delete.mockResolvedValue({ affected: 1 });

      await service.deleteAttribute(query, mockJwtPayload, deviceId, scope);

      const [, , wsMessage] = mockPublishWebsocketMessage.mock.calls[0];
      expect(wsMessage.payload).toEqual(
        expect.objectContaining({
          deviceId,
          scope,
          action: 'DELETE',
          data: ['temp'],
        }),
      );
    });

    it('should return false when delete affected 0 rows', async () => {
      mockQueryBuilder({ getRawMany: [{ key: 'temp' }] });
      attributeRepository.delete.mockResolvedValue({ affected: 0 });

      const result = await service.deleteAttribute(query, mockJwtPayload, deviceId, scope);

      expect(result).toBe(false);
    });

    it('should validate ownership before deleting', async () => {
      mockQueryBuilder({ getRawMany: [] });

      await service.deleteAttribute(query, mockJwtPayload, deviceId, scope);

      expect(deviceService.validateDeviceOwnership).toHaveBeenCalledWith(deviceId, mockJwtPayload);
    });
  });

  // =========================================================
  // compareWithValue
  // =========================================================
  describe('compareWithValue', () => {
    it('should return false when attribute not found', async () => {
      attributeRepository.findOne.mockResolvedValue(null);

      const result = await service.compareWithValue(deviceId, scope, 'temp', CompareOperatorEnum.GT, 30);

      expect(result).toBe(false);
    });

    it('should delegate to compareTelemetryData with stored value', async () => {
      attributeRepository.findOne.mockResolvedValue({ value: 25 });
      mockCompareTelemetryData.mockReturnValue(true);

      const result = await service.compareWithValue(deviceId, scope, 'temp', CompareOperatorEnum.GT, 20);

      expect(mockCompareTelemetryData).toHaveBeenCalledWith(25, 20, CompareOperatorEnum.GT);
      expect(result).toBe(true);
    });

    it('should return false when comparison fails', async () => {
      attributeRepository.findOne.mockResolvedValue({ value: 25 });
      mockCompareTelemetryData.mockReturnValue(false);

      const result = await service.compareWithValue(deviceId, scope, 'temp', CompareOperatorEnum.LT, 20);

      expect(result).toBe(false);
    });

    it('should query attribute by deviceId, scope and key', async () => {
      attributeRepository.findOne.mockResolvedValue({ value: 25 });
      mockCompareTelemetryData.mockReturnValue(true);

      await service.compareWithValue(deviceId, scope, 'temp', CompareOperatorEnum.GT, 20);

      expect(attributeRepository.findOne).toHaveBeenCalledWith({
        where: { deviceId, scope, key: 'temp' },
      });
    });
  });
});
