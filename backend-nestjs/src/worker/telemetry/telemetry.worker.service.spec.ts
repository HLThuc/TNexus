import { RedisPipelineMock } from '@/redis/constants/redis.data.mock';
import { RedisService } from '@/redis/redis.service';
import { MockTransactionManager, QbMock } from '@/shared/data/common.data.mock';
import { DataTypeEnum } from '@/shared/data/common.enum';
import { RedisChannel, RedisKey } from '@/shared/utils/redis-key.util';
import { DeviceLatestMetric } from '@/telemetry/entities/device-latest-metric.entity';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { TelemetryWorkerService } from './telemetry.worker.service';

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
type QbMock2 = QbMock & {
  orIgnore: jest.Mock<QbMock, []>;
};

/** Base QbMock factory — every chainable method returns qb itself */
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

/** Insert QB (Telemetry) — has extra orIgnore */
function createInsertQbMock(execute?: jest.Mock<Promise<unknown>, []>): QbMock2 {
  const base = createQbMockBase({ execute });
  const qb = base as QbMock2;
  qb.orIgnore = jest.fn<QbMock, []>();
  qb.orIgnore.mockReturnValue(qb);
  return qb;
}

/** Upsert QB (DeviceLatestMetric) — plain QbMock */
function createUpsertQbMock(execute?: jest.Mock<Promise<unknown>, []>): QbMock {
  return createQbMockBase({ execute });
}

/** Repository QB for `deviceLatestMetricRepository.createQueryBuilder('dlm')` */
function mockRepositoryQb(overrides: { getMany?: unknown[] }, repository: { createQueryBuilder: jest.Mock }): QbMock {
  const qb = createQbMockBase({ getMany: overrides.getMany });
  repository.createQueryBuilder.mockReturnValue(qb);
  return qb;
}

/**
 * Transaction manager mock.
 * `createQueryBuilder()` is called twice inside transaction:
 *   1. Telemetry insert    -> QbMock2 (with orIgnore)
 *   2. DeviceLatest upsert -> QbMock  (only orUpdate)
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
type RedisServiceForWorker = {
  subscribe: jest.Mock<Promise<unknown>, [string, (channel: string, message: string) => Promise<void> | void]>;
  subscribeOnReadyEvent: jest.Mock<Promise<void>, ['telemetry' | 'common', () => Promise<void>]>;
  unsubscribeOnReadyEvent: jest.Mock<void, ['telemetry' | 'common', () => Promise<void>]>;
  redisTlClient: {
    call: jest.Mock<Promise<unknown>, unknown[]>;
    lmpop: jest.Mock<Promise<[string, string[]] | null>, unknown[]>;
    llen: jest.Mock<Promise<string | null>, [string]>;
    pipeline: jest.Mock<RedisPipelineMock, []>;
  };
};

describe('TelemetryWorkerService', () => {
  let service: TelemetryWorkerService;
  let module: TestingModule;

  let redisService: RedisServiceForWorker;
  let dataSource: {
    transaction: jest.Mock<Promise<unknown>, [(m: MockTransactionManager) => Promise<unknown>]>;
  };
  let deviceLatestMetricRepository: {
    createQueryBuilder: jest.Mock<QbMock, []>;
  };
  let configService: { get: jest.Mock<unknown, [string, unknown?]> };

  let pipelineMock: RedisPipelineMock & {
    hgetall: jest.Mock<RedisPipelineMock, [string]>;
    del: jest.Mock<RedisPipelineMock, [string]>;
  };

  let subscribedHandler: (channel: string, message: string) => Promise<void> | void;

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
    };

    redisService = {
      subscribe: jest
        .fn<Promise<unknown>, [string, (channel: string, message: string) => Promise<void> | void]>()
        .mockImplementation(async (_channel, handler) => {
          subscribedHandler = handler;
          return Promise.resolve(undefined);
        }),
      subscribeOnReadyEvent: jest
        .fn<Promise<void>, ['telemetry' | 'common', () => Promise<void>]>()
        .mockResolvedValue(undefined),
      unsubscribeOnReadyEvent: jest.fn<void, ['telemetry' | 'common', () => Promise<void>]>(),
      redisTlClient: {
        call: jest.fn<Promise<unknown>, unknown[]>(),
        lmpop: jest.fn<Promise<[string, string[]] | null>, unknown[]>(),
        llen: jest.fn<Promise<string | null>, [string]>(),
        pipeline: jest.fn<RedisPipelineMock, []>().mockReturnValue(pipelineMock),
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
        TelemetryWorkerService,
        { provide: ConfigService, useValue: configService },
        { provide: RedisService, useValue: redisService },
        { provide: DataSource, useValue: dataSource },
        { provide: getRepositoryToken(DeviceLatestMetric), useValue: deviceLatestMetricRepository },
      ],
    }).compile();

    service = module.get<TelemetryWorkerService>(TelemetryWorkerService);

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
    expect(service).toBeDefined();
  });

  // =========================================================
  // onModuleInit / onModuleDestroy
  // =========================================================
  describe('onModuleInit', () => {
    it('should load config, set interval, subscribe channel, register ready callback', async () => {
      jest.useFakeTimers();
      await service.onModuleInit();

      expect(configService.get).toHaveBeenCalledWith('TELEMETRY_BATCH_SIZE', 500);
      expect(configService.get).toHaveBeenCalledWith('TELEMETRY_FLUSH_INTERVAL_SEC', 30);
      expect(configService.get).toHaveBeenCalledWith('TELEMETRY_FLUSH_RETRY_TIME', 3);
      expect(redisService.subscribe).toHaveBeenCalledWith(RedisChannel.FLUSH_TELEMETRY, expect.any(Function));
      expect(redisService.subscribeOnReadyEvent).toHaveBeenCalledWith('telemetry', expect.any(Function));
    });

    it('should fallback flushRetryTime to 1 when config <= 0', async () => {
      jest.useFakeTimers();
      configService.get.mockImplementation((key: string, defaultValue?: unknown) => {
        if (key === 'TELEMETRY_FLUSH_RETRY_TIME') return 0;
        return defaultValue;
      });

      await service.onModuleInit();

      expect((service as unknown as { flushRetryTime: number }).flushRetryTime).toBe(1);
    });

    it('should call processTelemetryBatch on interval fire', async () => {
      jest.useFakeTimers();
      await service.onModuleInit();
      const spy = jest.spyOn(service, 'processTelemetryBatch').mockResolvedValue(undefined);

      jest.advanceTimersByTime(30_000);
      await Promise.resolve();

      expect(spy).toHaveBeenCalled();
    });

    it('should call FT.CREATE when telemetry ready callback fires', async () => {
      jest.useFakeTimers();
      await service.onModuleInit();

      const readyCb = redisService.subscribeOnReadyEvent.mock.calls[0][1];
      redisService.redisTlClient.call.mockResolvedValue('OK');

      await readyCb();

      expect(redisService.redisTlClient.call).toHaveBeenCalledWith(
        'FT.CREATE',
        'idx:telemetry',
        'ON',
        'HASH',
        'PREFIX',
        '1',
        'tlqueue:',
        'SCHEMA',
        'deviceId',
        'TAG',
        'metricName',
        'TAG',
        'status',
        'TAG',
        'timestamp',
        'NUMERIC',
      );
    });

    it('should swallow FT.CREATE "Index already exists" error', async () => {
      jest.useFakeTimers();
      await service.onModuleInit();

      const readyCb = redisService.subscribeOnReadyEvent.mock.calls[0][1];
      redisService.redisTlClient.call.mockRejectedValue(new Error('Index already exists'));

      await expect(readyCb()).resolves.toBeUndefined();
    });

    it('should swallow other FT.CREATE errors', async () => {
      jest.useFakeTimers();
      await service.onModuleInit();

      const readyCb = redisService.subscribeOnReadyEvent.mock.calls[0][1];
      redisService.redisTlClient.call.mockRejectedValue(new Error('some other error'));

      await expect(readyCb()).resolves.toBeUndefined();
    });
  });

  describe('onModuleDestroy', () => {
    it('should clear interval timer and unsubscribe ready event', async () => {
      jest.useFakeTimers();
      await service.onModuleInit();
      const readyCb = redisService.subscribeOnReadyEvent.mock.calls[0][1];

      service.onModuleDestroy();

      expect(redisService.unsubscribeOnReadyEvent).toHaveBeenCalledWith('telemetry', readyCb);
      expect((service as unknown as { timer?: NodeJS.Timeout }).timer).toBeDefined();
    });
  });

  // =========================================================
  // flushTelemetryBatch — lmpop + pipeline parsing
  // =========================================================
  describe('flushTelemetryBatch — pipeline parsing', () => {
    it('should return early when lmpop returns null', async () => {
      redisService.redisTlClient.lmpop.mockResolvedValue(null);

      await service.flushTelemetryBatch();

      expect(redisService.redisTlClient.lmpop).toHaveBeenCalledWith(1, RedisKey.telemetryQueue, 'LEFT', 'COUNT', 500);
    });

    it('should return early when lmpop returns wrong queue key', async () => {
      redisService.redisTlClient.lmpop.mockResolvedValue(['other-queue', ['key1']]);

      await service.flushTelemetryBatch();

      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('should return early when lmpop returns empty key list', async () => {
      redisService.redisTlClient.lmpop.mockResolvedValue([RedisKey.telemetryQueue, []]);

      await service.flushTelemetryBatch();

      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('should log error and return when pipeline exec returns empty', async () => {
      redisService.redisTlClient.lmpop.mockResolvedValue([RedisKey.telemetryQueue, ['tlqueue:dev-1:temp:123']]);
      pipelineMock.exec.mockResolvedValueOnce([]);

      await service.flushTelemetryBatch();

      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('should save processed records and clean up redis keys on success', async () => {
      redisService.redisTlClient.lmpop.mockResolvedValue([RedisKey.telemetryQueue, ['tlqueue:dev-1:temp:123']]);
      pipelineMock.exec.mockResolvedValueOnce([mockRawResult]).mockResolvedValueOnce([]);
      mockGetDataType.mockReturnValue(DataTypeEnum.INT);

      mockRepositoryQb({ getMany: [] }, deviceLatestMetricRepository);
      const managerMock = createManagerMock();
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(managerMock),
      );

      await service.flushTelemetryBatch();

      expect(dataSource.transaction).toHaveBeenCalled();
      expect(managerMock.createQueryBuilder).toHaveBeenCalledTimes(2);
      expect(pipelineMock.del).toHaveBeenCalledWith('tlqueue:dev-1:temp:123');
    });

    it('should use orIgnore when inserting Telemetry to avoid duplicate key errors', async () => {
      redisService.redisTlClient.lmpop.mockResolvedValue([RedisKey.telemetryQueue, ['tlqueue:dev-1:temp:123']]);
      pipelineMock.exec.mockResolvedValueOnce([mockRawResult]).mockResolvedValueOnce([]);
      mockRepositoryQb({ getMany: [] }, deviceLatestMetricRepository);

      const insertExecute = jest.fn().mockResolvedValue({});
      const managerMock = createManagerMock({ insertExecute });
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(managerMock),
      );

      await service.flushTelemetryBatch();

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
      redisService.redisTlClient.lmpop.mockResolvedValue([RedisKey.telemetryQueue, ['tlqueue:dev-1:temp:123']]);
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

      await service.flushTelemetryBatch();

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

    /** Get records pushed into Telemetry insert */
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
      const keys = raws.map((_, i) => `k${i}`);
      redisService.redisTlClient.lmpop.mockResolvedValue([RedisKey.telemetryQueue, keys]);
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

      await service.flushTelemetryBatch();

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

      await service.flushTelemetryBatch();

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

      await service.flushTelemetryBatch();

      expect(getInsertedRecords(managerMock)).toHaveLength(3);
      expect(getUpsertedRecords(managerMock)).toHaveLength(3);
    });

    it('should skip records older than deletedAt', async () => {
      const deletedAt = new Date(1700000002000);
      const oldRecord = buildRaw('12345', 'temp', 1700000000000, JSON.stringify(20)); // < deletedAt
      const freshRecord = buildRaw('12345', 'temp', 1700000005000, JSON.stringify(30)); // > deletedAt

      setupRawRecords([oldRecord, freshRecord], [{ deviceId: '12345', metricName: 'temp', deletedAt }]);
      const managerMock = setupManager();

      await service.flushTelemetryBatch();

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

      await service.flushTelemetryBatch();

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
        .spyOn((service as unknown as { logger: { error: (m: string) => void } }).logger, 'error')
        .mockImplementation(() => undefined);

      await service.flushTelemetryBatch();

      expect(loggerSpy).toHaveBeenCalledWith('logic bug, telemetry rc data is null');
      expect(getInsertedRecords(managerMock)).toHaveLength(1);
    });

    it('should still dedup + filter when batch size is 1 (single record)', async () => {
      const record = buildRaw('12345', 'temp', 1700000000000, JSON.stringify(42));

      setupRawRecords([record]);
      const managerMock = setupManager();

      await service.flushTelemetryBatch();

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
      redisService.redisTlClient.lmpop.mockResolvedValue([RedisKey.telemetryQueue, ['tlqueue:dev-1:temp:123']]);
      pipelineMock.exec.mockResolvedValueOnce([mockRawResult]).mockResolvedValueOnce([]);
      mockRepositoryQb({ getMany: [] }, deviceLatestMetricRepository);
    }

    it('should retry on retryable DB failure, sleep between attempts, and log error', async () => {
      setupSaveSuccess();
      const loggerSpy = jest
        .spyOn((service as unknown as { logger: { error: (m: string) => void } }).logger, 'error')
        .mockImplementation(() => undefined);

      const retryableError = Object.assign(new Error('db fail'), { code: 'ECONNRESET' });
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(retryableError);
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(createManagerMock({ insertExecute })),
      );

      await service.flushTelemetryBatch();

      expect(insertExecute).toHaveBeenCalledTimes(3);
      expect(mockSleep).toHaveBeenCalledTimes(2);
      expect(mockSleep).toHaveBeenNthCalledWith(1, 1000);
      expect(mockSleep).toHaveBeenNthCalledWith(2, 2000);
      expect(loggerSpy).toHaveBeenCalled();
    });

    it('should NOT sleep after the final retry attempt', async () => {
      setupSaveSuccess();
      const retryableError = Object.assign(new Error('db fail'), { code: 'ECONNRESET' });
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(retryableError);
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(createManagerMock({ insertExecute })),
      );

      await service.flushTelemetryBatch();

      expect(mockSleep).toHaveBeenCalledTimes(2);
    });

    it('should drop batch immediately on NON-retryable DB error (no retries, no sleep)', async () => {
      setupSaveSuccess();
      const nonRetryableError = Object.assign(new Error('syntax error'), { code: '42601' });
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(nonRetryableError);
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(createManagerMock({ insertExecute })),
      );

      await service.flushTelemetryBatch();

      expect(insertExecute).toHaveBeenCalledTimes(1);
      expect(mockSleep).not.toHaveBeenCalled();
    });

    it('should delete tllm cache keys when all retries fail', async () => {
      setupSaveSuccess();
      const retryableError = Object.assign(new Error('db fail'), { code: 'ECONNRESET' });
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(retryableError);
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(createManagerMock({ insertExecute })),
      );

      await service.flushTelemetryBatch();

      expect(pipelineMock.del).toHaveBeenCalledWith([RedisKey.telemetryLimit('dev-1')]);
    });

    it('should still clean tlKeys and decrement counter even when save fails', async () => {
      setupSaveSuccess();
      const retryableError = Object.assign(new Error('db fail'), { code: 'ECONNRESET' });
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(retryableError);
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(createManagerMock({ insertExecute })),
      );

      await service.flushTelemetryBatch();

      expect(pipelineMock.del).toHaveBeenCalledWith('tlqueue:dev-1:temp:123');
    });
  });

  // =========================================================
  // processTelemetryBatch
  // =========================================================
  describe('processTelemetryBatch', () => {
    it('should loop while llen >= batch size', async () => {
      const flushSpy = jest.spyOn(service, 'flushTelemetryBatch').mockResolvedValue(undefined);
      redisService.redisTlClient.llen
        .mockResolvedValueOnce('500')
        .mockResolvedValueOnce('500')
        .mockResolvedValueOnce('0');

      await service.processTelemetryBatch();

      // 1 initial flush + 2 loop flushes = 3
      expect(flushSpy).toHaveBeenCalledTimes(3);
    });

    it('should stop when llen is null', async () => {
      const flushSpy = jest.spyOn(service, 'flushTelemetryBatch').mockResolvedValue(undefined);
      redisService.redisTlClient.llen.mockResolvedValue(null);

      await service.processTelemetryBatch();

      expect(flushSpy).toHaveBeenCalledTimes(1);
    });

    it('should stop when llen < batch size', async () => {
      const flushSpy = jest.spyOn(service, 'flushTelemetryBatch').mockResolvedValue(undefined);
      redisService.redisTlClient.llen.mockResolvedValue('100');

      await service.processTelemetryBatch();

      expect(flushSpy).toHaveBeenCalledTimes(1);
    });

    it('should swallow errors from flushTelemetryBatch', async () => {
      jest.spyOn(service, 'flushTelemetryBatch').mockRejectedValue(new Error('boom'));
      const loggerSpy = jest
        .spyOn((service as unknown as { logger: { error: (m: string) => void } }).logger, 'error')
        .mockImplementation(() => undefined);

      await expect(service.processTelemetryBatch()).resolves.toBeUndefined();
      expect(loggerSpy).toHaveBeenCalled();
    });
  });

  // =========================================================
  // message handler (via redisService.subscribe)
  // =========================================================
  describe('message handler', () => {
    it('should call processTelemetryBatch when message received on flush channel', async () => {
      jest.useFakeTimers();
      await service.onModuleInit();
      const spy = jest.spyOn(service, 'processTelemetryBatch').mockResolvedValue(undefined);

      subscribedHandler(RedisChannel.FLUSH_TELEMETRY, 'flush');
      await Promise.resolve();
      await Promise.resolve();

      expect(spy).toHaveBeenCalled();
    });

    it('should ignore messages on other channels', async () => {
      jest.useFakeTimers();
      await service.onModuleInit();
      const spy = jest.spyOn(service, 'processTelemetryBatch').mockResolvedValue(undefined);

      subscribedHandler('other-channel', 'msg');
      await Promise.resolve();

      expect(spy).not.toHaveBeenCalled();
    });

    it('should catch and log errors from processTelemetryBatch', async () => {
      jest.useFakeTimers();
      await service.onModuleInit();
      jest.spyOn(service, 'processTelemetryBatch').mockRejectedValue(new Error('boom'));
      const loggerSpy = jest
        .spyOn((service as unknown as { logger: { error: (m: string, e?: unknown) => void } }).logger, 'error')
        .mockImplementation(() => undefined);

      subscribedHandler(RedisChannel.FLUSH_TELEMETRY, 'flush');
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
      (service as unknown as { isFlushing: boolean }).isFlushing = true;

      await service.processTelemetryBatch();

      expect(redisService.redisTlClient.lmpop).not.toHaveBeenCalled();
    });
  });

  // =========================================================
  // isRetryableDbError — via saveProcessedBatchData
  // =========================================================
  describe('isRetryableDbError (behavior via saveProcessedBatchData)', () => {
    function setupSaveSuccess() {
      redisService.redisTlClient.lmpop.mockResolvedValue([RedisKey.telemetryQueue, ['tlqueue:dev-1:temp:123']]);
      pipelineMock.exec.mockResolvedValueOnce([mockRawResult]).mockResolvedValueOnce([]);
      mockRepositoryQb({ getMany: [] }, deviceLatestMetricRepository);
    }

    const retryableCodes = ['08006', '40001', '40P01', '53300', '53400', '55P03', '57P01', '57P02', '57P03'];
    it.each(retryableCodes)('should retry on code %s', async (code) => {
      setupSaveSuccess();
      const err = Object.assign(new Error('db'), { code });
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(err);
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(createManagerMock({ insertExecute })),
      );

      await service.flushTelemetryBatch();

      expect(insertExecute).toHaveBeenCalledTimes(3);
    });

    const networkCodes = [
      'ECONNRESET',
      'ECONNREFUSED',
      'ETIMEDOUT',
      'EPIPE',
      'EHOSTUNREACH',
      'ENETUNREACH',
      'EAI_AGAIN',
    ];
    it.each(networkCodes)('should retry on network code %s', async (code) => {
      setupSaveSuccess();
      const err = Object.assign(new Error('db'), { code });
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(err);
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(createManagerMock({ insertExecute })),
      );

      await service.flushTelemetryBatch();

      expect(insertExecute).toHaveBeenCalledTimes(3);
    });

    it('should read code from driverError.code when present', async () => {
      setupSaveSuccess();
      const err = Object.assign(new Error('db'), { driverError: { code: 'ECONNRESET' } });
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(err);
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(createManagerMock({ insertExecute })),
      );

      await service.flushTelemetryBatch();

      expect(insertExecute).toHaveBeenCalledTimes(3);
    });

    it('should NOT retry on non-retryable code', async () => {
      setupSaveSuccess();
      const err = Object.assign(new Error('db'), { code: '42601' });
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(err);
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(createManagerMock({ insertExecute })),
      );

      await service.flushTelemetryBatch();

      expect(insertExecute).toHaveBeenCalledTimes(1);
    });

    it('should NOT retry when error has no code', async () => {
      setupSaveSuccess();
      const err = new Error('db');
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(err);
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(createManagerMock({ insertExecute })),
      );

      await service.flushTelemetryBatch();

      expect(insertExecute).toHaveBeenCalledTimes(1);
    });
  });
});
