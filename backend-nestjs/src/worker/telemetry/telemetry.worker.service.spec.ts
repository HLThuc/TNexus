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
 * `createQueryBuilder()` is called twice inside a transaction attempt:
 *   1. Telemetry insert    -> QbMock2 (with orIgnore)
 *   2. DeviceLatest upsert -> QbMock  (only orUpdate)
 *
 * NOTE: the dispatcher is a `mockImplementation` keyed on a per-manager call
 * counter — NOT `mockReturnValueOnce`. `mockReturnValueOnce` only yields the
 * QBs for the first two calls *ever* on that jest.fn; if an attempt aborts
 * after the first call (or if the manager is reused across retries), the
 * second slot gets consumed / mis-aligned and `createQueryBuilder()` can
 * return `undefined`. A fresh manager is created per transaction attempt by
 * the test helpers below, and the counter keeps the insert/upsert pairing
 * correct even if an attempt throws mid-way.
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
  let callCount = 0;

  const manager = {
    query: jest.fn().mockResolvedValue(undefined),
    count: jest.fn().mockResolvedValue(0),
    save: jest.fn().mockResolvedValue(undefined),
    update: jest.fn().mockResolvedValue(undefined),
    insert: jest.fn().mockResolvedValue(undefined),
    createQueryBuilder: jest.fn<QbMock | QbMock2, []>().mockImplementation(() => {
      const qb = callCount === 0 ? insertQb : upsertQb;
      callCount += 1;
      return qb;
    }),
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
    /** Lua command defined in onApplicationBootstrap: KEYS=2, ARGV=count */
    getTelemetryFromQueue: jest.Mock<Promise<string[]>, [string, string, number]>;
    defineCommand: jest.Mock<void, [string, { lua: string; numberOfKeys: number }]>;
    llen: jest.Mock<Promise<string | null>, [string]>;
    ltrim: jest.Mock<Promise<unknown>, [string, number, number]>;
    pipeline: jest.Mock<RedisPipelineMock, []>;
  };
};

type Manager = ReturnType<typeof createManagerMock>;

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
        getTelemetryFromQueue: jest.fn<Promise<string[]>, [string, string, number]>(),
        defineCommand: jest.fn<void, [string, { lua: string; numberOfKeys: number }]>(),
        llen: jest.fn<Promise<string | null>, [string]>(),
        ltrim: jest.fn<Promise<unknown>, [string, number, number]>().mockResolvedValue('OK'),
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

  // -------------------------------------------------------------
  // Shared drivers
  //
  // Every transaction attempt gets a FRESH manager (so the
  // createQueryBuilder dispatcher resets). The `insertExecute` /
  // `upsertExecute` spies are shared across attempts so call counts
  // accumulate, which is what the retry tests assert on.
  // -------------------------------------------------------------

  interface BatchSetup {
    keys?: string[];
    hgetallResults?: Array<[Error | null, unknown]>;
    deletedEntities?: unknown[];
    insertExecute?: jest.Mock<Promise<unknown>, []>;
    upsertExecute?: jest.Mock<Promise<unknown>, []>;
  }

  /**
   * Stage one telemetry flush (fetch + hgetall + cleanup) and return accessors
   * for the transaction managers created during it.
   *
   * `firstManager()` returns the manager from the first transaction attempt,
   * or a fresh dummy manager if the transaction was never invoked (e.g. all
   * records were filtered out by deletedAt). This lets success-path tests read
   * `insertQb.values` / `upsertQb.values` without special-casing.
   */
  function setupBatch(overrides?: BatchSetup): {
    firstManager: () => Manager;
    managers: () => Manager[];
  } {
    const keys = overrides?.keys ?? ['tlqueue:dev-1:temp:123'];
    const hgetallResults = overrides?.hgetallResults ?? [mockRawResult];

    redisService.redisTlClient.getTelemetryFromQueue.mockResolvedValueOnce(keys);
    pipelineMock.exec
      .mockResolvedValueOnce(hgetallResults) // hgetall pipeline
      .mockResolvedValueOnce([]); // cleanup pipeline

    redisService.redisTlClient.llen.mockResolvedValueOnce('0'); // stop loop after one flush

    mockRepositoryQb({ getMany: overrides?.deletedEntities ?? [] }, deviceLatestMetricRepository);

    const managers: Manager[] = [];
    dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) => {
      const manager = createManagerMock({
        insertExecute: overrides?.insertExecute,
        upsertExecute: overrides?.upsertExecute,
      });
      managers.push(manager);
      return cb(manager);
    });

    const fallback = createManagerMock();
    return {
      firstManager: () => managers[0] ?? fallback,
      managers: () => managers,
    };
  }

  function getInsertedRecords(managerMock: Manager): Array<{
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

  function getUpsertedRecords(managerMock: Manager): Array<{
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

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // =========================================================
  // onApplicationBootstrap / OnApplicationShutdown
  // =========================================================
  describe('onApplicationBootstrap', () => {
    it('should load config, set interval, subscribe channel, register ready callback', async () => {
      jest.useFakeTimers();
      await service.onApplicationBootstrap();

      expect(configService.get).toHaveBeenCalledWith('TELEMETRY_BATCH_SIZE', 500);
      expect(configService.get).toHaveBeenCalledWith('TELEMETRY_FLUSH_INTERVAL_SEC', 30);
      expect(configService.get).toHaveBeenCalledWith('TELEMETRY_FLUSH_RETRY_TIME', 3);
      expect(redisService.subscribe).toHaveBeenCalledWith(RedisChannel.FLUSH_TELEMETRY, expect.any(Function));
      expect(redisService.subscribeOnReadyEvent).toHaveBeenCalledWith('telemetry', expect.any(Function));
    });

    it('should define the getTelemetryFromQueue Lua command with 2 keys', async () => {
      jest.useFakeTimers();
      await service.onApplicationBootstrap();

      expect(redisService.redisTlClient.defineCommand).toHaveBeenCalledWith(
        'getTelemetryFromQueue',
        expect.objectContaining({
          numberOfKeys: 2,
          lua: expect.stringContaining('LMPOP') as string,
        }),
      );
    });

    it('should call processTelemetryBatch on interval fire', async () => {
      jest.useFakeTimers();
      await service.onApplicationBootstrap();

      // Observable behavior: interval fire causes a queue fetch.
      redisService.redisTlClient.getTelemetryFromQueue.mockResolvedValue([]);

      jest.advanceTimersByTime(30_000);
      await Promise.resolve();

      expect(redisService.redisTlClient.getTelemetryFromQueue).toHaveBeenCalled();
    });

    it('should call FT.CREATE when telemetry ready callback fires', async () => {
      jest.useFakeTimers();
      await service.onApplicationBootstrap();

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
      await service.onApplicationBootstrap();

      const readyCb = redisService.subscribeOnReadyEvent.mock.calls[0][1];
      redisService.redisTlClient.call.mockRejectedValue(new Error('Index already exists'));

      await expect(readyCb()).resolves.toBeUndefined();
    });

    it('should swallow other FT.CREATE errors', async () => {
      jest.useFakeTimers();
      await service.onApplicationBootstrap();

      const readyCb = redisService.subscribeOnReadyEvent.mock.calls[0][1];
      redisService.redisTlClient.call.mockRejectedValue(new Error('some other error'));

      await expect(readyCb()).resolves.toBeUndefined();
    });
  });

  describe('onApplicationShutdown', () => {
    it('should unsubscribe ready event', async () => {
      jest.useFakeTimers();
      await service.onApplicationBootstrap();
      const readyCb = redisService.subscribeOnReadyEvent.mock.calls[0][1];

      service.onApplicationShutdown();

      expect(redisService.unsubscribeOnReadyEvent).toHaveBeenCalledWith('telemetry', readyCb);
    });

    it('should stop the interval so no further flushes occur after shutdown', async () => {
      jest.useFakeTimers();
      await service.onApplicationBootstrap();
      redisService.redisTlClient.getTelemetryFromQueue.mockResolvedValue([]);

      service.onApplicationShutdown();
      jest.advanceTimersByTime(60_000);
      await Promise.resolve();

      expect(redisService.redisTlClient.getTelemetryFromQueue).not.toHaveBeenCalled();
    });
  });

  // =========================================================
  // processTelemetryBatch — queue fetch & pipeline parsing
  // =========================================================
  describe('processTelemetryBatch — queue fetch & pipeline parsing', () => {
    it('should return early when getTelemetryFromQueue returns empty array', async () => {
      redisService.redisTlClient.getTelemetryFromQueue.mockResolvedValue([]);

      await service.processTelemetryBatch();

      expect(redisService.redisTlClient.getTelemetryFromQueue).toHaveBeenCalledWith(
        RedisKey.telemetryQueue,
        RedisKey.telemetryProcessingQueue,
        500,
      );
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('should not call transaction when pipeline exec returns empty', async () => {
      redisService.redisTlClient.getTelemetryFromQueue.mockResolvedValueOnce(['tlqueue:dev-1:temp:123']);
      pipelineMock.exec.mockResolvedValueOnce([]);
      redisService.redisTlClient.llen.mockResolvedValueOnce('0');

      await service.processTelemetryBatch();

      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('should save processed records and delete fetched keys on success', async () => {
      mockGetDataType.mockReturnValue(DataTypeEnum.INT);
      setupBatch();

      await service.processTelemetryBatch();

      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
      expect(pipelineMock.del).toHaveBeenCalledWith('tlqueue:dev-1:temp:123');
    });

    it('should use orIgnore when inserting Telemetry and orUpdate for DeviceLatestMetric', async () => {
      const { firstManager } = setupBatch();

      await service.processTelemetryBatch();

      const managerMock = firstManager();
      expect(managerMock.insertQb.insert).toHaveBeenCalled();
      expect(managerMock.insertQb.orIgnore).toHaveBeenCalled();
      expect(managerMock.upsertQb.orUpdate).toHaveBeenCalled();
    });

    it('should filter out records older than deletedAt', async () => {
      const deletedRecord = { ...mockValidatedData };
      mockValidateInstance.mockReturnValue(deletedRecord);

      setupBatch({
        hgetallResults: [[null, deletedRecord]],
        deletedEntities: [{ deviceId: 'dev-1', metricName: 'temp', deletedAt: new Date() }],
      });

      await service.processTelemetryBatch();

      expect(dataSource.transaction).not.toHaveBeenCalled();
    });
  });

  // =========================================================
  // processTelemetryBatch — dedup & filtering
  // =========================================================
  describe('processTelemetryBatch — dedup & filtering', () => {
    function buildRaw(deviceId: string, metricName: string, timestamp: number, value: string): [null, unknown] {
      return [null, { deviceId, metricName, timestamp, value }];
    }

    it('should dedup records with same deviceId+metricName+timestamp — last write wins', async () => {
      const raw1 = buildRaw('12345', 'temp', 1700000000000, JSON.stringify(25));
      const raw2 = buildRaw('12345', 'temp', 1700000000000, JSON.stringify(99));
      const raw3 = buildRaw('12345', 'temp', 1700000000001, JSON.stringify(30));

      const { firstManager } = setupBatch({
        keys: ['k0', 'k1', 'k2'],
        hgetallResults: [raw1, raw2, raw3],
      });

      await service.processTelemetryBatch();

      const inserted = getInsertedRecords(firstManager());
      expect(inserted).toHaveLength(2);
      expect(inserted.map((r) => r.timestamp.getTime()).sort()).toEqual([1700000000000, 1700000000001]);
      expect(inserted.find((r) => r.timestamp.getTime() === 1700000000000)?.valInt).toBe(99);
    });

    it('should keep only newest record per deviceId+metricName in latest upsert', async () => {
      const raw1 = buildRaw('12345', 'temp', 1700000000000, JSON.stringify(20));
      const raw2 = buildRaw('12345', 'temp', 1700000000005, JSON.stringify(25));
      const raw3 = buildRaw('12345', 'humidity', 1700000000003, JSON.stringify(60));

      const { firstManager } = setupBatch({
        keys: ['k0', 'k1', 'k2'],
        hgetallResults: [raw1, raw2, raw3],
      });

      await service.processTelemetryBatch();

      const managerMock = firstManager();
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

      const { firstManager } = setupBatch({
        keys: ['k0', 'k1', 'k2'],
        hgetallResults: [raw1, raw2, raw3],
      });

      await service.processTelemetryBatch();

      const managerMock = firstManager();
      expect(getInsertedRecords(managerMock)).toHaveLength(3);
      expect(getUpsertedRecords(managerMock)).toHaveLength(3);
    });

    it('should skip records older than deletedAt', async () => {
      const deletedAt = new Date(1700000002000);
      const oldRecord = buildRaw('12345', 'temp', 1700000000000, JSON.stringify(20)); // < deletedAt
      const freshRecord = buildRaw('12345', 'temp', 1700000005000, JSON.stringify(30)); // > deletedAt

      const { firstManager } = setupBatch({
        keys: ['k0', 'k1'],
        hgetallResults: [oldRecord, freshRecord],
        deletedEntities: [{ deviceId: '12345', metricName: 'temp', deletedAt }],
      });

      await service.processTelemetryBatch();

      const managerMock = firstManager();
      expect(getInsertedRecords(managerMock)).toHaveLength(1);
      expect(getUpsertedRecords(managerMock)).toHaveLength(1);
      expect(getInsertedRecords(managerMock)[0].timestamp.getTime()).toBe(1700000005000);
      expect(getUpsertedRecords(managerMock)[0].timestamp.getTime()).toBe(1700000005000);
    });

    it('should skip record when deletedAt equals record timestamp', async () => {
      const ts = 1700000000000;
      const record = buildRaw('12345', 'temp', ts, JSON.stringify(20));

      setupBatch({
        keys: ['k0'],
        hgetallResults: [record],
        deletedEntities: [{ deviceId: '12345', metricName: 'temp', deletedAt: new Date(ts) }],
      });

      await service.processTelemetryBatch();

      expect(dataSource.transaction).not.toHaveBeenCalled();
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

      const { firstManager } = setupBatch({
        keys: ['k0', 'k1'],
        hgetallResults: [invalid, valid],
      });
      const loggerSpy = jest
        .spyOn((service as unknown as { logger: { error: (m: string) => void } }).logger, 'error')
        .mockImplementation(() => undefined);

      await service.processTelemetryBatch();

      expect(loggerSpy).toHaveBeenCalledWith('logic bug, telemetry rc data is null');
      expect(getInsertedRecords(firstManager())).toHaveLength(1);
    });

    it('should still dedup + filter when batch size is 1 (single record)', async () => {
      const record = buildRaw('12345', 'temp', 1700000000000, JSON.stringify(42));

      const { firstManager } = setupBatch({
        keys: ['k0'],
        hgetallResults: [record],
      });

      await service.processTelemetryBatch();

      const managerMock = firstManager();
      expect(getInsertedRecords(managerMock)).toHaveLength(1);
      expect(getUpsertedRecords(managerMock)).toHaveLength(1);
      expect(getInsertedRecords(managerMock)[0].valInt).toBe(42);
    });
  });

  // =========================================================
  // processTelemetryBatch — save retry
  // =========================================================
  describe('processTelemetryBatch — save retry', () => {
    it('should retry on retryable DB failure, sleep between attempts, and log error', async () => {
      const loggerSpy = jest
        .spyOn((service as unknown as { logger: { error: (m: string) => void } }).logger, 'error')
        .mockImplementation(() => undefined);

      const retryableError = Object.assign(new Error('db fail'), { code: 'ECONNRESET' });
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(retryableError);
      setupBatch({ insertExecute });

      await service.processTelemetryBatch();

      expect(insertExecute).toHaveBeenCalledTimes(3);
      expect(mockSleep).toHaveBeenCalledTimes(2);
      expect(mockSleep).toHaveBeenNthCalledWith(1, 1000);
      expect(mockSleep).toHaveBeenNthCalledWith(2, 2000);
      expect(loggerSpy).toHaveBeenCalled();
    });

    it('should NOT sleep after the final retry attempt', async () => {
      const retryableError = Object.assign(new Error('db fail'), { code: 'ECONNRESET' });
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(retryableError);
      setupBatch({ insertExecute });

      await service.processTelemetryBatch();

      expect(mockSleep).toHaveBeenCalledTimes(2);
    });

    it('should drop batch immediately on NON-retryable DB error (no retries, no sleep)', async () => {
      const nonRetryableError = Object.assign(new Error('syntax error'), { code: '42601' });
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(nonRetryableError);
      setupBatch({ insertExecute });

      await service.processTelemetryBatch();

      expect(insertExecute).toHaveBeenCalledTimes(1);
      expect(mockSleep).not.toHaveBeenCalled();
    });

    it('should delete telemetryLimit cache keys when all retries fail', async () => {
      const retryableError = Object.assign(new Error('db fail'), { code: 'ECONNRESET' });
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(retryableError);
      setupBatch({ insertExecute });

      await service.processTelemetryBatch();

      expect(pipelineMock.del).toHaveBeenCalledWith([RedisKey.telemetryLimit('dev-1')]);
    });

    it('should still clean fetched tlKeys even when save fails', async () => {
      const retryableError = Object.assign(new Error('db fail'), { code: 'ECONNRESET' });
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(retryableError);
      setupBatch({ insertExecute });

      await service.processTelemetryBatch();

      expect(pipelineMock.del).toHaveBeenCalledWith('tlqueue:dev-1:temp:123');
    });

    it('should not delete telemetryLimit cache keys when save succeeds', async () => {
      setupBatch();

      await service.processTelemetryBatch();

      expect(pipelineMock.del).not.toHaveBeenCalledWith([RedisKey.telemetryLimit('dev-1')]);
    });
  });

  // =========================================================
  // processTelemetryBatch — processing queue cleanup
  // =========================================================
  describe('processTelemetryBatch — processing queue cleanup', () => {
    it('should ltrim the processing queue by the number of fetched keys', async () => {
      setupBatch({
        keys: ['k1', 'k2', 'k3'],
        hgetallResults: [
          [null, mockValidatedData],
          [null, mockValidatedData],
          [null, mockValidatedData],
        ],
      });

      await service.processTelemetryBatch();

      expect(redisService.redisTlClient.ltrim).toHaveBeenCalledWith(RedisKey.telemetryProcessingQueue, 3, -1);
    });
  });

  // =========================================================
  // processTelemetryBatch — loop control & error handling
  // =========================================================
  describe('processTelemetryBatch — loop control & error handling', () => {
    it('should flush once and stop when llen is null after initial flush', async () => {
      setupBatch();

      await service.processTelemetryBatch();

      expect(redisService.redisTlClient.getTelemetryFromQueue).toHaveBeenCalledTimes(1);
      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    });

    it('should flush once and stop when llen < batch size', async () => {
      setupBatch();

      await service.processTelemetryBatch();

      expect(redisService.redisTlClient.getTelemetryFromQueue).toHaveBeenCalledTimes(1);
    });

    it('should loop while llen >= batch size', async () => {
      redisService.redisTlClient.getTelemetryFromQueue
        .mockResolvedValueOnce(['k1'])
        .mockResolvedValueOnce(['k2'])
        .mockResolvedValueOnce(['k3']);

      pipelineMock.exec
        .mockResolvedValueOnce([mockRawResult])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([mockRawResult])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([mockRawResult])
        .mockResolvedValueOnce([]);

      redisService.redisTlClient.llen
        .mockResolvedValueOnce('500') // >= batch -> loop
        .mockResolvedValueOnce('500') // >= batch -> loop
        .mockResolvedValueOnce('0'); // < batch -> stop

      mockRepositoryQb({ getMany: [] }, deviceLatestMetricRepository);
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(createManagerMock()),
      );

      await service.processTelemetryBatch();

      // 1 initial flush + 2 loop flushes
      expect(redisService.redisTlClient.getTelemetryFromQueue).toHaveBeenCalledTimes(3);
      expect(dataSource.transaction).toHaveBeenCalledTimes(3);
    });

    it('should swallow errors from the flush', async () => {
      redisService.redisTlClient.getTelemetryFromQueue.mockRejectedValue(new Error('boom'));
      const loggerSpy = jest
        .spyOn((service as unknown as { logger: { error: (m: string) => void } }).logger, 'error')
        .mockImplementation(() => undefined);

      await expect(service.processTelemetryBatch()).resolves.toBeUndefined();
      expect(loggerSpy).toHaveBeenCalled();
    });

    it('should not run a second flush when already flushing (re-entrancy guard)', async () => {
      // Start a flush that resolves slowly; while it is in-flight, call again.
      let resolveFirst!: () => void;
      redisService.redisTlClient.getTelemetryFromQueue.mockImplementationOnce(
        () =>
          new Promise<string[]>((resolve) => {
            resolveFirst = () => resolve([]);
          }),
      );

      const first = service.processTelemetryBatch();
      // second call while first is still in-flight must be a no-op
      await service.processTelemetryBatch();
      expect(redisService.redisTlClient.getTelemetryFromQueue).toHaveBeenCalledTimes(1);

      resolveFirst();
      await first;
    });

    it('should allow a subsequent flush after the previous one finished', async () => {
      redisService.redisTlClient.getTelemetryFromQueue.mockResolvedValue([]);

      await service.processTelemetryBatch();
      await service.processTelemetryBatch();

      expect(redisService.redisTlClient.getTelemetryFromQueue).toHaveBeenCalledTimes(2);
    });
  });

  // =========================================================
  // message handler (via redisService.subscribe)
  // =========================================================
  describe('message handler', () => {
    it('should flush when message received on flush channel', async () => {
      jest.useFakeTimers();
      await service.onApplicationBootstrap();
      redisService.redisTlClient.getTelemetryFromQueue.mockResolvedValue([]);

      subscribedHandler(RedisChannel.FLUSH_TELEMETRY, 'flush');
      await Promise.resolve();
      await Promise.resolve();

      expect(redisService.redisTlClient.getTelemetryFromQueue).toHaveBeenCalled();
    });

    it('should ignore messages on other channels', async () => {
      jest.useFakeTimers();
      await service.onApplicationBootstrap();
      redisService.redisTlClient.getTelemetryFromQueue.mockResolvedValue([]);

      subscribedHandler('other-channel', 'msg');
      await Promise.resolve();

      expect(redisService.redisTlClient.getTelemetryFromQueue).not.toHaveBeenCalled();
    });

    it('should catch and log errors from the flush', async () => {
      jest.useFakeTimers();
      await service.onApplicationBootstrap();
      redisService.redisTlClient.getTelemetryFromQueue.mockRejectedValue(new Error('boom'));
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
  // isRetryableDbError — via processTelemetryBatch
  // =========================================================
  describe('isRetryableDbError (behavior via processTelemetryBatch)', () => {
    const retryableCodes = ['08006', '40001', '40P01', '53300', '53400', '55P03', '57P01', '57P02', '57P03'];
    it.each(retryableCodes)('should retry on code %s', async (code) => {
      const err = Object.assign(new Error('db'), { code });
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(err);
      setupBatch({ insertExecute });

      await service.processTelemetryBatch();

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
      const err = Object.assign(new Error('db'), { code });
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(err);
      setupBatch({ insertExecute });

      await service.processTelemetryBatch();

      expect(insertExecute).toHaveBeenCalledTimes(3);
    });

    it('should read code from driverError.code when present', async () => {
      const err = Object.assign(new Error('db'), { driverError: { code: 'ECONNRESET' } });
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(err);
      setupBatch({ insertExecute });

      await service.processTelemetryBatch();

      expect(insertExecute).toHaveBeenCalledTimes(3);
    });

    it('should NOT retry on non-retryable code', async () => {
      const err = Object.assign(new Error('db'), { code: '42601' });
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(err);
      setupBatch({ insertExecute });

      await service.processTelemetryBatch();

      expect(insertExecute).toHaveBeenCalledTimes(1);
    });

    it('should NOT retry when error has no code', async () => {
      const err = new Error('db');
      const insertExecute = jest.fn<Promise<unknown>, []>().mockRejectedValue(err);
      setupBatch({ insertExecute });

      await service.processTelemetryBatch();

      expect(insertExecute).toHaveBeenCalledTimes(1);
    });
  });
});
