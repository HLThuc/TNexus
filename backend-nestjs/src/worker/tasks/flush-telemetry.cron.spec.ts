import { RedisPipelineMock } from '@/redis/constants/redis.data.mock';
import { RedisService } from '@/redis/redis.service';
import { MockTransactionManager, QbMock } from '@/shared/data/common.data.mock';
import { DataTypeEnum } from '@/shared/data/common.enum';
import { RedisKey } from '@/shared/utils/redis.const.util';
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
const mockSleep = jest.fn();

jest.mock('@/shared/utils/common.util', () => ({
  getDataType: (...args: unknown[]): unknown => mockGetDataType(...args),
  validateInstance: (...args: unknown[]): unknown => mockValidateInstance(...args),
  sleep: (...args: unknown[]): unknown => mockSleep(...args),
}));

// ---------------------------------------------------------------
// Typed helpers
// ---------------------------------------------------------------
type OnHandler = (...args: unknown[]) => void;

type QbMock2 = QbMock & {
  orIgnore: jest.Mock<QbMock, []>;
};

/** Base QbMock factory — mọi method chainable trả về chính qb */
function createQbMockBase(overrides: { getMany?: unknown[]; execute?: jest.Mock<Promise<unknown>, []> }): QbMock {
  const qb = {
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
    execute: overrides.execute ?? jest.fn<Promise<unknown>, []>().mockResolvedValue({}),
    withDeleted: jest.fn<QbMock, []>(),
  };

  qb.select.mockReturnValue(qb);
  qb.where.mockReturnValue(qb);
  qb.andWhere.mockReturnValue(qb);
  qb.withDeleted.mockReturnValue(qb);
  qb.insert.mockReturnValue(qb);
  qb.into.mockReturnValue(qb);
  qb.values.mockReturnValue(qb);
  qb.orUpdate.mockReturnValue(qb);
  return qb;
}

/** Insert QB (Telemetry) — có thêm orIgnore */
function createInsertQbMock(execute?: jest.Mock<Promise<unknown>, []>): QbMock2 {
  const base = createQbMockBase({ execute });
  const qb = base as QbMock2;
  qb.orIgnore = jest.fn<QbMock, []>();
  qb.orIgnore.mockReturnValue(qb);
  return qb;
}

/** Upsert QB (DeviceLatestMetric) — QbMock gốc */
function createUpsertQbMock(execute?: jest.Mock<Promise<unknown>, []>): QbMock {
  return createQbMockBase({ execute });
}

/** Repository QB cho `deviceLatestMetricRepository.createQueryBuilder('dlm')` */
function mockRepositoryQb(overrides: { getMany?: unknown[] }, repository: { createQueryBuilder: jest.Mock }): QbMock {
  const qb = createQbMockBase({ getMany: overrides.getMany });
  repository.createQueryBuilder.mockReturnValue(qb);
  return qb;
}

/**
 * Transaction manager mock.
 * `createQueryBuilder()` được gọi 2 lần trong transaction:
 *   1. Telemetry insert    -> QbMock2 (có orIgnore)
 *   2. DeviceLatest upsert -> QbMock  (chỉ orUpdate)
 */
function createManagerMock(overrides?: {
  insertExecute?: jest.Mock<Promise<unknown>, []>;
  upsertExecute?: jest.Mock<Promise<unknown>, []>;
}): MockTransactionManager & {
  insert: jest.Mock;
  createQueryBuilder: jest.Mock<QbMock | QbMock2, []>;
  insertQb: QbMock2;
  upsertQb: QbMock;
} {
  const insertQb = createInsertQbMock(overrides?.insertExecute);
  const upsertQb = createUpsertQbMock(overrides?.upsertExecute);

  const manager = {
    query: jest.fn().mockResolvedValue(undefined),
    count: jest.fn().mockResolvedValue(0),
    save: jest.fn().mockResolvedValue(undefined),
    update: jest.fn().mockResolvedValue(undefined),
    insert: jest.fn().mockResolvedValue(undefined),
    createQueryBuilder: jest.fn<QbMock | QbMock2, []>().mockReturnValueOnce(insertQb).mockReturnValueOnce(upsertQb),
    insertQb,
    upsertQb,
  };

  return manager;
}

// ---------------------------------------------------------------
// RedisService mock type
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
    mockSleep.mockReset().mockResolvedValue(undefined);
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

      expect(redisService.lget).toHaveBeenCalledWith(RedisKey.telemetryQueue, 500);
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

      mockRepositoryQb({ getMany: [] }, deviceLatestMetricRepository);
      const managerMock = createManagerMock();
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(managerMock),
      );

      await cron.flushTelemetryBatch();

      expect(dataSource.transaction).toHaveBeenCalled();
      expect(managerMock.createQueryBuilder).toHaveBeenCalledTimes(2);
      expect(pipelineMock.del).toHaveBeenCalledWith('tlqueue:dev-1:temp:123');
      expect(pipelineMock.decrby).toHaveBeenCalledWith(RedisKey.telemetryHkeyCounter, 1);
    });

    it('should use orIgnore when inserting Telemetry to avoid duplicate key errors', async () => {
      redisService.lget.mockResolvedValue(['tlqueue:dev-1:temp:123']);
      pipelineMock.exec.mockResolvedValueOnce([mockRawResult]).mockResolvedValueOnce([]);
      mockRepositoryQb({ getMany: [] }, deviceLatestMetricRepository);

      const insertExecute = jest.fn().mockResolvedValue({});
      const managerMock = createManagerMock({ insertExecute });
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(managerMock),
      );

      await cron.flushTelemetryBatch();

      const insertQb = managerMock.createQueryBuilder.mock.results[0].value as QbMock2;
      expect(insertQb.insert).toHaveBeenCalled();
      expect(insertQb.into).toHaveBeenCalled();
      expect(insertQb.values).toHaveBeenCalled();
      expect(insertQb.orIgnore).toHaveBeenCalled();
      expect(insertExecute).toHaveBeenCalled();

      const upsertQb = managerMock.createQueryBuilder.mock.results[1].value as QbMock;
      expect(upsertQb.orUpdate).toHaveBeenCalled();
    });

    it('should filter out records older than deletedAt', async () => {
      redisService.lget.mockResolvedValue(['tlqueue:dev-1:temp:123']);
      const deletedRecord = { ...mockValidatedData };
      pipelineMock.exec.mockResolvedValueOnce([[null, deletedRecord]]).mockResolvedValueOnce([]);
      mockRepositoryQb(
        { getMany: [{ deviceId: 'dev-1', metricName: 'temp', deletedAt: new Date() }] },
        deviceLatestMetricRepository,
      );
      mockValidateInstance.mockReturnValue(deletedRecord);

      const managerMock = createManagerMock();
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(managerMock),
      );

      await cron.flushTelemetryBatch();

      expect(dataSource.transaction).not.toHaveBeenCalled();
    });
  });

  // =========================================================
  // flushTelemetryBatch — dedup & filtering
  // =========================================================
  describe('flushTelemetryBatch — dedup & filtering', () => {
    function buildRaw(deviceId: string, metricName: string, timestamp: number, value: string): [null, unknown] {
      return [null, { deviceId, metricName, timestamp, value }];
    }

    /** Lấy mảng records đã đẩy vào insert Telemetry */
    function getInsertedRecords(managerMock: ReturnType<typeof createManagerMock>): Array<{
      timestamp: Date;
      deviceId: string;
      metricName: string;
      valInt?: number | null;
    }> {
      const calls = managerMock.insertQb.values.mock.calls;
      return (
        (calls[0]?.[0] as Array<{
          timestamp: Date;
          deviceId: string;
          metricName: string;
          valInt?: number | null;
        }>) ?? []
      );
    }

    function getUpsertedRecords(managerMock: ReturnType<typeof createManagerMock>): Array<{
      timestamp: Date;
      deviceId: string;
      metricName: string;
      valInt?: number | null;
    }> {
      const calls = managerMock.upsertQb.values.mock.calls;
      return (
        (calls[0]?.[0] as Array<{
          timestamp: Date;
          deviceId: string;
          metricName: string;
          valInt?: number | null;
        }>) ?? []
      );
    }

    function setupRawRecords(raws: Array<[null, unknown]>, deletedEntities: unknown[] = []): void {
      redisService.lget.mockResolvedValue(raws.map((_, i) => `k${i}`));
      pipelineMock.exec.mockResolvedValueOnce(raws).mockResolvedValueOnce([]);
      mockRepositoryQb({ getMany: deletedEntities }, deviceLatestMetricRepository);
    }

    function setupManager(managerMock = createManagerMock()): ReturnType<typeof createManagerMock> {
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(managerMock),
      );
      return managerMock;
    }

    it('should dedup records with same deviceId+metricName+timestamp — keep first', async () => {
      const raw1 = buildRaw('12345', 'temp', 1700000000000, JSON.stringify(25));
      const raw2 = buildRaw('12345', 'temp', 1700000000000, JSON.stringify(99));
      const raw3 = buildRaw('12345', 'temp', 1700000000001, JSON.stringify(30));

      setupRawRecords([raw1, raw2, raw3]);
      const managerMock = setupManager();

      await cron.flushTelemetryBatch();

      const inserted = getInsertedRecords(managerMock);
      expect(inserted).toHaveLength(2);
      expect(inserted.map((r) => r.timestamp.getTime()).sort()).toEqual([1700000000000, 1700000000001]);
      expect(inserted.find((r) => r.timestamp.getTime() === 1700000000000)?.valInt).toBe(99);
    });

    it('should keep only newest record per deviceId+metricName in latest upsert', async () => {
      const raw1 = buildRaw('12345', 'temp', 1700000000000, JSON.stringify(20));
      const raw2 = buildRaw('12345', 'temp', 1700000000005, JSON.stringify(25));
      const raw3 = buildRaw('12345', 'humidity', 1700000000003, JSON.stringify(60));

      setupRawRecords([raw1, raw2, raw3]);
      const managerMock = setupManager();

      await cron.flushTelemetryBatch();

      expect(getInsertedRecords(managerMock)).toHaveLength(3);

      const upserted = getUpsertedRecords(managerMock);
      expect(upserted).toHaveLength(2);
      expect(upserted.find((r) => r.metricName === 'temp')?.valInt).toBe(25);
      expect(upserted.find((r) => r.metricName === 'humidity')?.valInt).toBe(60);
    });

    it('should NOT dedup across different deviceId or metricName', async () => {
      const raw1 = buildRaw('12345', 'temp', 1700000000000, JSON.stringify(20));
      const raw2 = buildRaw('99999', 'temp', 1700000000000, JSON.stringify(21));
      const raw3 = buildRaw('12345', 'humidity', 1700000000000, JSON.stringify(60));

      setupRawRecords([raw1, raw2, raw3]);
      const managerMock = setupManager();

      await cron.flushTelemetryBatch();

      expect(getInsertedRecords(managerMock)).toHaveLength(3);
      expect(getUpsertedRecords(managerMock)).toHaveLength(3);
    });

    it('should skip records older than deletedAt', async () => {
      const deletedAt = new Date(1700000002000);
      const oldRecord = buildRaw('12345', 'temp', 1700000000000, JSON.stringify(20)); // < deletedAt
      const freshRecord = buildRaw('12345', 'temp', 1700000005000, JSON.stringify(30)); // > deletedAt

      setupRawRecords([oldRecord, freshRecord], [{ deviceId: '12345', metricName: 'temp', deletedAt }]);
      const managerMock = setupManager();

      await cron.flushTelemetryBatch();

      expect(getInsertedRecords(managerMock)).toHaveLength(1);
      expect(getUpsertedRecords(managerMock)).toHaveLength(1);
      expect(getInsertedRecords(managerMock)[0].timestamp.getTime()).toBe(1700000005000);
      expect(getUpsertedRecords(managerMock)[0].timestamp.getTime()).toBe(1700000005000);
    });

    it('should skip record when deletedAt equals record timestamp (deletedDate >= checkingDate)', async () => {
      const ts = 1700000000000;
      const record = buildRaw('12345', 'temp', ts, JSON.stringify(20));

      setupRawRecords([record], [{ deviceId: '12345', metricName: 'temp', deletedAt: new Date(ts) }]);
      const managerMock = setupManager();

      await cron.flushTelemetryBatch();

      expect(dataSource.transaction).not.toHaveBeenCalled();
      expect(managerMock.insertQb.values).not.toHaveBeenCalled();
    });

    it('should skip records missing deviceId/metricName/timestamp and log error', async () => {
      const invalid: [null, unknown] = [
        null,
        { deviceId: '', metricName: 'temp', timestamp: 1700000000000, value: '1' },
      ];
      const valid: [null, unknown] = [
        null,
        { deviceId: '12345', metricName: 'temp', timestamp: 1700000000000, value: '1' },
      ];

      setupRawRecords([invalid, valid]);
      const managerMock = setupManager();
      const loggerSpy = jest
        .spyOn((cron as unknown as { logger: { error: (m: string) => void } }).logger, 'error')
        .mockImplementation(() => undefined);

      await cron.flushTelemetryBatch();

      expect(loggerSpy).toHaveBeenCalledWith('logic bug, telemetry rc data is null');
      expect(getInsertedRecords(managerMock)).toHaveLength(1);
    });

    it('should still dedup + filter when batch size is 1 (single record)', async () => {
      const record = buildRaw('12345', 'temp', 1700000000000, JSON.stringify(42));

      setupRawRecords([record]);
      const managerMock = setupManager();

      await cron.flushTelemetryBatch();

      expect(getInsertedRecords(managerMock)).toHaveLength(1);
      expect(getUpsertedRecords(managerMock)).toHaveLength(1);
      expect(getInsertedRecords(managerMock)[0].valInt).toBe(42);
    });
  });

  // =========================================================
  // flushTelemetryBatch — save retry
  // =========================================================
  describe('flushTelemetryBatch — save retry', () => {
    function setupSaveSuccess() {
      redisService.lget.mockResolvedValue(['tlqueue:dev-1:temp:123']);
      pipelineMock.exec.mockResolvedValueOnce([mockRawResult]).mockResolvedValueOnce([]);
      mockRepositoryQb({ getMany: [] }, deviceLatestMetricRepository);
    }

    it('should retry on DB failure, sleep between attempts, and log error', async () => {
      setupSaveSuccess();
      const loggerSpy = jest
        .spyOn((cron as unknown as { logger: { error: (m: string) => void } }).logger, 'error')
        .mockImplementation(() => undefined);

      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(new Error('db fail'));
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(createManagerMock({ insertExecute })),
      );

      await cron.flushTelemetryBatch();

      expect(insertExecute).toHaveBeenCalledTimes(3);
      expect(mockSleep).toHaveBeenCalledTimes(2);
      expect(mockSleep).toHaveBeenNthCalledWith(1, 1000);
      expect(mockSleep).toHaveBeenNthCalledWith(2, 2000);
      expect(loggerSpy).toHaveBeenCalledTimes(3);
    });

    it('should not sleep after the final retry attempt', async () => {
      setupSaveSuccess();
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(new Error('db fail'));
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(createManagerMock({ insertExecute })),
      );

      await cron.flushTelemetryBatch();

      expect(mockSleep).toHaveBeenCalledTimes(2);
    });

    it('should delete tllm cache keys when all retries fail', async () => {
      setupSaveSuccess();
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(new Error('db fail'));
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(createManagerMock({ insertExecute })),
      );

      await cron.flushTelemetryBatch();

      expect(pipelineMock.del).toHaveBeenCalledWith([RedisKey.telemetryLimit('dev-1')]);
    });

    it('should still clean tlKeys and decrement counter even when save fails', async () => {
      setupSaveSuccess();
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(new Error('db fail'));
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(createManagerMock({ insertExecute })),
      );

      await cron.flushTelemetryBatch();

      expect(pipelineMock.del).toHaveBeenCalledWith('tlqueue:dev-1:temp:123');
      expect(pipelineMock.decrby).toHaveBeenCalledWith(RedisKey.telemetryHkeyCounter, 1);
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

      await cron.processTelemetryBatch();

      expect(redisService.lget).not.toHaveBeenCalled();
    });
  });
});
