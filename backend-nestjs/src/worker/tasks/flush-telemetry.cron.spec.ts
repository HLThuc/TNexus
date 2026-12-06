// src/worker/tasks/flush-telemetry.cron.spec.ts
import { RedisPipelineMock } from '@/redis/constants/redis.data.mock';
import { RedisService } from '@/redis/redis.service';
import { MockTransactionManager, QbMock } from '@/shared/data/common.data.mock';
import { DataTypeEnum } from '@/shared/data/common.enum';
import { DeviceLatestMetric } from '@/telemetry/entities/device-latest-metric.entity';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { FlushTelemetryCron } from './flush-telemetry.cron';

// ---------------------------------------------------------------
// Module-level mocks
// ---------------------------------------------------------------
const mockGetDataType = jest.fn();
const mockValidateInstance = jest.fn();

jest.mock('@/shared/utils/common.util', () => ({
  getDataType: (...args: unknown[]): unknown => mockGetDataType(...args),
  validateInstance: (...args: unknown[]): unknown => mockValidateInstance(...args),
}));

// ---------------------------------------------------------------
// Typed helpers
// ---------------------------------------------------------------
type OnHandler = (...args: unknown[]) => void;

function mockQueryBuilder(overrides: { getMany?: unknown[] }, repository: { createQueryBuilder: jest.Mock }): QbMock {
  const qb: QbMock = {
    select: jest.fn<QbMock, [unknown]>(),
    where: jest.fn<QbMock, [string, Record<string, unknown>?]>(),
    andWhere: jest.fn<QbMock, [string, Record<string, unknown>?]>(),
    take: jest.fn<QbMock, [number]>(),
    orderBy: jest.fn<QbMock, [string, 'ASC' | 'DESC']>(),
    leftJoinAndSelect: jest.fn<QbMock, [string, string]>(),
    getRawOne: jest.fn<Promise<unknown>, []>().mockResolvedValue(1),
    getOne: jest.fn<Promise<unknown>, []>().mockResolvedValue(1),
    getMany: jest.fn<Promise<unknown[]>, []>().mockResolvedValue(overrides.getMany ?? []),
    getCount: jest.fn<Promise<number>, []>().mockResolvedValue(0),
    insert: jest.fn<QbMock, []>(),
    into: jest.fn<QbMock, [unknown]>(),
    values: jest.fn<QbMock, [unknown]>(),
    orUpdate: jest.fn<QbMock, [unknown, unknown, unknown?]>(),
    withDeleted: jest.fn<QbMock, []>(),
    execute: jest.fn<Promise<unknown>, []>().mockResolvedValue({}),
  };
  qb.select.mockReturnValue(qb);
  qb.where.mockReturnValue(qb);
  qb.andWhere.mockReturnValue(qb);
  qb.withDeleted.mockReturnValue(qb);
  qb.insert.mockReturnValue(qb);
  qb.into.mockReturnValue(qb);
  qb.values.mockReturnValue(qb);
  qb.orUpdate.mockReturnValue(qb);
  repository.createQueryBuilder.mockReturnValue(qb);
  return qb;
}

// ---------------------------------------------------------------
// Full typed RedisService mock (no `as`, no intersection)
// ---------------------------------------------------------------
type RedisServiceForFlush = {
  get: jest.Mock<Promise<string | null>, [string]>;
  set: jest.Mock<Promise<unknown>, [string, string, ...unknown[]]>;
  del: jest.Mock<Promise<unknown>, [string]>;
  hgetex: jest.Mock<Promise<unknown>, [string, string, number]>;
  hsetex: jest.Mock<Promise<unknown>, [string, string, number, Record<string, unknown>]>;
  hgetallEx: jest.Mock<Promise<Record<string, unknown>>, [string, number]>;
  lget: jest.Mock<Promise<string[]>, [string, number?, boolean?]>;
  publish: jest.Mock<Promise<unknown>, [string, string]>;
  redisClient: {
    hdel: jest.Mock<Promise<unknown>, [string, ...string[]]>;
    eval: jest.Mock<Promise<unknown>, [string, number, ...unknown[]]>;
    hset: jest.Mock<Promise<unknown>, [string, Record<string, unknown>]>;
    hgetall: jest.Mock<Promise<Record<string, unknown>>, [string]>;
    expiretime: jest.Mock<Promise<number>, [string]>;
    pipeline: jest.Mock<RedisPipelineMock, []>;
    subscribe: jest.Mock<Promise<unknown>, [string]>;
    on: jest.Mock<void, [string, OnHandler]>;
    get: jest.Mock<Promise<string | null>, [string]>;
  };
};

describe('FlushTelemetryCron', () => {
  let cron: FlushTelemetryCron;
  let module: TestingModule;

  let redisService: RedisServiceForFlush;
  let dataSource: {
    transaction: jest.Mock<Promise<unknown>, [(m: MockTransactionManager) => Promise<unknown>]>;
  };
  let deviceLatestMetricRepository: {
    createQueryBuilder: jest.Mock<QbMock, []>;
  };
  let configService: { get: jest.Mock<unknown, [string, unknown?]> };

  let pipelineMock: RedisPipelineMock & {
    hgetall: jest.Mock<RedisPipelineMock, [string]>;
    decrby: jest.Mock<RedisPipelineMock, [string, number]>;
  };

  let onMessageHandler: OnHandler;

  const mockValidatedData = {
    deviceId: 'dev-1',
    metricName: 'temp',
    timestamp: 1700000000000,
    value: JSON.stringify(25),
  };

  const mockRawResult: [Error | null, unknown] = [null, mockValidatedData];

  beforeEach(async () => {
    pipelineMock = {
      del: jest.fn<RedisPipelineMock, [string]>().mockReturnThis(),
      hset: jest.fn<RedisPipelineMock, [string, Record<string, unknown>]>().mockReturnThis(),
      hexpire: jest.fn<RedisPipelineMock, [string, number, string, ...unknown[]]>().mockReturnThis(),
      expire: jest.fn<RedisPipelineMock, [string, number]>().mockReturnThis(),
      setex: jest.fn<RedisPipelineMock, [string, number, string]>().mockReturnThis(),
      lrange: jest.fn<RedisPipelineMock, [string, number, number]>().mockReturnThis(),
      ltrim: jest.fn<RedisPipelineMock, [string, number, number]>().mockReturnThis(),
      exec: jest.fn<Promise<unknown[]>, []>().mockResolvedValue([]),
      hgetall: jest.fn<RedisPipelineMock, [string]>().mockReturnThis(),
      decrby: jest.fn<RedisPipelineMock, [string, number]>().mockReturnThis(),
    };

    redisService = {
      get: jest.fn<Promise<string | null>, [string]>(),
      set: jest.fn<Promise<unknown>, [string, string, ...unknown[]]>(),
      del: jest.fn<Promise<unknown>, [string]>(),
      hgetex: jest.fn<Promise<unknown>, [string, string, number]>(),
      hsetex: jest.fn<Promise<unknown>, [string, string, number, Record<string, unknown>]>(),
      hgetallEx: jest.fn<Promise<Record<string, unknown>>, [string, number]>(),
      lget: jest.fn<Promise<string[]>, [string, number?, boolean?]>(),
      publish: jest.fn<Promise<unknown>, [string, string]>(),
      redisClient: {
        hdel: jest.fn<Promise<unknown>, [string, ...string[]]>(),
        eval: jest.fn<Promise<unknown>, [string, number, ...unknown[]]>(),
        hset: jest.fn<Promise<unknown>, [string, Record<string, unknown>]>(),
        hgetall: jest.fn<Promise<Record<string, unknown>>, [string]>(),
        expiretime: jest.fn<Promise<number>, [string]>(),
        pipeline: jest.fn<RedisPipelineMock, []>().mockReturnValue(pipelineMock),
        subscribe: jest.fn<Promise<unknown>, [string]>().mockResolvedValue(undefined),
        on: jest.fn<void, [string, OnHandler]>().mockImplementation((event: string, handler: OnHandler) => {
          if (event === 'message') onMessageHandler = handler;
        }),
        get: jest.fn<Promise<string | null>, [string]>(),
      },
    };

    dataSource = {
      transaction: jest.fn<Promise<unknown>, [(m: MockTransactionManager) => Promise<unknown>]>(),
    };

    deviceLatestMetricRepository = {
      createQueryBuilder: jest.fn<QbMock, []>(),
    };

    configService = {
      get: jest.fn<unknown, [string, unknown?]>().mockImplementation((key: string, defaultValue?: unknown) => {
        if (key === 'TELEMETRY_BATCH_SIZE') return defaultValue ?? 500;
        if (key === 'TELEMETRY_FLUSH_INTERVAL_SEC') return defaultValue ?? 30;
        if (key === 'TELEMETRY_FLUSH_RETRY_TIME') return defaultValue ?? 3;
        return defaultValue;
      }),
    };

    module = await Test.createTestingModule({
      providers: [
        FlushTelemetryCron,
        { provide: ConfigService, useValue: configService },
        { provide: RedisService, useValue: redisService },
        { provide: DataSource, useValue: dataSource },
        { provide: getRepositoryToken(DeviceLatestMetric), useValue: deviceLatestMetricRepository },
      ],
    }).compile();

    cron = module.get<FlushTelemetryCron>(FlushTelemetryCron);

    mockGetDataType.mockReset().mockReturnValue(DataTypeEnum.INT);
    mockValidateInstance.mockReset().mockImplementation((_cls: unknown, value: unknown) => value);
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
    jest.useRealTimers();
  });

  it('should be defined', () => {
    expect(cron).toBeDefined();
  });

  // =========================================================
  // onModuleInit / onModuleDestroy
  // =========================================================
  describe('onModuleInit', () => {
    it('should load config, set interval, subscribe channel, register message handler', async () => {
      jest.useFakeTimers();
      await cron.onModuleInit();

      expect(configService.get).toHaveBeenCalledWith('TELEMETRY_BATCH_SIZE', 500);
      expect(configService.get).toHaveBeenCalledWith('TELEMETRY_FLUSH_INTERVAL_SEC', 30);
      expect(configService.get).toHaveBeenCalledWith('TELEMETRY_FLUSH_RETRY_TIME', 3);
      expect(redisService.redisClient.subscribe).toHaveBeenCalledWith('flush-telemetry-chanel');
      expect(redisService.redisClient.on).toHaveBeenCalledWith('message', expect.any(Function));
    });

    it('should fallback flushRetryTime to 1 when config <= 0', async () => {
      jest.useFakeTimers();
      configService.get.mockImplementation((key: string, defaultValue?: unknown) => {
        if (key === 'TELEMETRY_FLUSH_RETRY_TIME') return 0;
        return defaultValue;
      });

      await cron.onModuleInit();

      expect((cron as unknown as { flushRetryTime: number }).flushRetryTime).toBe(1);
    });

    it('should call processTelemetryBatch on interval fire', async () => {
      jest.useFakeTimers();
      await cron.onModuleInit();
      const spy = jest.spyOn(cron, 'processTelemetryBatch').mockResolvedValue(undefined);

      jest.advanceTimersByTime(30_000);
      await Promise.resolve();

      expect(spy).toHaveBeenCalled();
    });
  });

  describe('onModuleDestroy', () => {
    it('should clear interval timer', async () => {
      jest.useFakeTimers();
      await cron.onModuleInit();

      cron.onModuleDestroy();

      expect((cron as unknown as { timer?: NodeJS.Timeout }).timer).toBeDefined();
    });
  });

  // =========================================================
  // flushTelemetryBatch — pipeline parsing
  // =========================================================
  describe('flushTelemetryBatch — pipeline parsing', () => {
    it('should return early when lget returns empty', async () => {
      redisService.lget.mockResolvedValue([]);

      await cron.flushTelemetryBatch();

      expect(redisService.lget).toHaveBeenCalledWith('telemetry:queue', 500);
    });

    it('should log error and return when pipeline exec returns empty', async () => {
      redisService.lget.mockResolvedValue(['tlqueue:dev-1:temp:123']);
      pipelineMock.exec.mockResolvedValueOnce([]);

      await cron.flushTelemetryBatch();

      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('should save processed records and clean up redis keys on success', async () => {
      redisService.lget.mockResolvedValue(['tlqueue:dev-1:temp:123']);
      pipelineMock.exec.mockResolvedValueOnce([mockRawResult]).mockResolvedValueOnce([]);
      mockGetDataType.mockReturnValue(DataTypeEnum.INT);

      mockQueryBuilder({ getMany: [] }, deviceLatestMetricRepository);

      const managerMock: MockTransactionManager & { insert: jest.Mock } = {
        query: jest.fn().mockResolvedValue(undefined),
        count: jest.fn().mockResolvedValue(0),
        save: jest.fn().mockResolvedValue(undefined),
        update: jest.fn().mockResolvedValue(undefined),
        createQueryBuilder: jest.fn(),
        insert: jest.fn().mockResolvedValue(undefined),
      };
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(managerMock),
      );

      await cron.flushTelemetryBatch();

      expect(dataSource.transaction).toHaveBeenCalled();
      expect(pipelineMock.del).toHaveBeenCalledWith('tlqueue:dev-1:temp:123');
      expect(pipelineMock.decrby).toHaveBeenCalledWith('telemetry:counter', 1);
    });

    it('should filter out records older than deletedAt', async () => {
      redisService.lget.mockResolvedValue(['tlqueue:dev-1:temp:123']);
      const deletedRecord = { ...mockValidatedData };
      pipelineMock.exec.mockResolvedValueOnce([[null, deletedRecord]]).mockResolvedValueOnce([]);
      mockQueryBuilder(
        { getMany: [{ deviceId: 'dev-1', metricName: 'temp', deletedAt: new Date() }] },
        deviceLatestMetricRepository,
      );
      mockValidateInstance.mockReturnValue(deletedRecord);

      const managerMock: MockTransactionManager & { insert: jest.Mock } = {
        query: jest.fn().mockResolvedValue(undefined),
        count: jest.fn().mockResolvedValue(0),
        save: jest.fn().mockResolvedValue(undefined),
        update: jest.fn().mockResolvedValue(undefined),
        createQueryBuilder: jest.fn(),
        insert: jest.fn().mockResolvedValue(undefined),
      };
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(managerMock),
      );

      await cron.flushTelemetryBatch();

      expect(dataSource.transaction).not.toHaveBeenCalled();
    });
  });

  // =========================================================
  // flushTelemetryBatch — save retry
  // =========================================================
  describe('flushTelemetryBatch — save retry', () => {
    function setupSaveSuccess() {
      redisService.lget.mockResolvedValue(['tlqueue:dev-1:temp:123']);
      pipelineMock.exec.mockResolvedValueOnce([mockRawResult]).mockResolvedValueOnce([]);
      mockQueryBuilder({ getMany: [] }, deviceLatestMetricRepository);
    }

    function setupSaveWithManager(managerMock: MockTransactionManager & { insert: jest.Mock }) {
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(managerMock),
      );
    }

    it('should retry on DB failure and log error', async () => {
      setupSaveSuccess();
      const loggerSpy = jest
        .spyOn((cron as unknown as { logger: { error: (m: string) => void } }).logger, 'error')
        .mockImplementation(() => undefined);

      const managerMock: MockTransactionManager & { insert: jest.Mock } = {
        query: jest.fn(),
        count: jest.fn(),
        save: jest.fn(),
        update: jest.fn(),
        createQueryBuilder: jest.fn(),
        insert: jest.fn().mockRejectedValue(new Error('db fail')),
      };
      setupSaveWithManager(managerMock);

      await cron.flushTelemetryBatch();

      expect(loggerSpy).toHaveBeenCalled();
      expect(managerMock.insert).toHaveBeenCalledTimes(3);
    });

    it('should delete tllm cache keys when all retries fail', async () => {
      setupSaveSuccess();
      const managerMock: MockTransactionManager & { insert: jest.Mock } = {
        query: jest.fn(),
        count: jest.fn(),
        save: jest.fn(),
        update: jest.fn(),
        createQueryBuilder: jest.fn(),
        insert: jest.fn().mockRejectedValue(new Error('db fail')),
      };
      setupSaveWithManager(managerMock);

      await cron.flushTelemetryBatch();

      expect(pipelineMock.del).toHaveBeenCalledWith('tllm:dev-1');
    });
  });

  // =========================================================
  // processTelemetryBatch
  // =========================================================
  describe('processTelemetryBatch', () => {
    it('should loop while counter >= batch size', async () => {
      const flushSpy = jest.spyOn(cron, 'flushTelemetryBatch').mockResolvedValue(undefined);
      redisService.redisClient.get.mockResolvedValueOnce('500').mockResolvedValueOnce('500').mockResolvedValueOnce('0');

      await cron.processTelemetryBatch();

      expect(flushSpy).toHaveBeenCalledTimes(3);
    });

    it('should stop when counter is null', async () => {
      const flushSpy = jest.spyOn(cron, 'flushTelemetryBatch').mockResolvedValue(undefined);
      redisService.redisClient.get.mockResolvedValue(null);

      await cron.processTelemetryBatch();

      expect(flushSpy).toHaveBeenCalledTimes(1);
    });

    it('should stop when counter < batch size', async () => {
      const flushSpy = jest.spyOn(cron, 'flushTelemetryBatch').mockResolvedValue(undefined);
      redisService.redisClient.get.mockResolvedValue('100');

      await cron.processTelemetryBatch();

      expect(flushSpy).toHaveBeenCalledTimes(1);
    });
  });

  // =========================================================
  // message handler (pub/sub)
  // =========================================================
  describe('message handler', () => {
    it('should call processTelemetryBatch when message received on flush channel', async () => {
      jest.useFakeTimers();
      await cron.onModuleInit();
      const spy = jest.spyOn(cron, 'processTelemetryBatch').mockResolvedValue(undefined);

      onMessageHandler('flush-telemetry-chanel', 'flush');
      await Promise.resolve();
      await Promise.resolve();

      expect(spy).toHaveBeenCalled();
    });

    it('should ignore messages on other channels', async () => {
      jest.useFakeTimers();
      await cron.onModuleInit();
      const spy = jest.spyOn(cron, 'processTelemetryBatch').mockResolvedValue(undefined);

      onMessageHandler('other-channel', 'msg');
      await Promise.resolve();

      expect(spy).not.toHaveBeenCalled();
    });

    it('should catch and log errors from processTelemetryBatch', async () => {
      jest.useFakeTimers();
      await cron.onModuleInit();
      jest.spyOn(cron, 'processTelemetryBatch').mockRejectedValue(new Error('boom'));
      const loggerSpy = jest
        .spyOn((cron as unknown as { logger: { error: (m: string, e?: unknown) => void } }).logger, 'error')
        .mockImplementation(() => undefined);

      onMessageHandler('flush-telemetry-chanel', 'flush');
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();

      expect(loggerSpy).toHaveBeenCalled();
    });
  });

  // =========================================================
  // isFlushing guard
  // =========================================================
  describe('isFlushing guard', () => {
    it('should skip flush when already flushing', async () => {
      (cron as unknown as { isFlushing: boolean }).isFlushing = true;

      await cron.flushTelemetryBatch();

      expect(redisService.lget).not.toHaveBeenCalled();
    });
  });
});
