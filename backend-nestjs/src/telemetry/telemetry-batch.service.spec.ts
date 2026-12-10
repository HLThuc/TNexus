import { RedisService } from '@/redis/redis.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { TelemetryBodyData } from './constants/telemetry.data';
import { TelemetryBatchService } from './telemetry-batch.service';

// ---------------------------------------------------------------
// Mock RedisKey.genTelemetryKey so we can assert deterministic keys
// ---------------------------------------------------------------
const mockGenTelemetryKey = jest.fn<string, [string]>();

jest.mock('@/shared/utils/redis-key.util', () => {
  const actual: Record<string, unknown> = jest.requireActual('@/shared/utils/redis-key.util');
  return {
    ...actual,
    RedisKey: {
      ...(actual.RedisKey as Record<string, unknown>),
      genTelemetryKey: (deviceId: string): string => mockGenTelemetryKey(deviceId),
    },
  };
});

// ---------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------
function buildSearchResponse(items: Array<Record<string, string>>): unknown[] {
  const rawResults = items.map((item) => {
    const extraAttrs: string[] = [];
    for (const [k, v] of Object.entries(item)) extraAttrs.push(k, v);
    return ['id', 'some-id', 'extra_attributes', extraAttrs];
  });
  return ['total_results', items.length, 'results', rawResults];
}

type PipelineMock = {
  hset: jest.Mock;
  expire: jest.Mock;
  rpush: jest.Mock;
  exec: jest.Mock;
};

function createPipelineMock(): PipelineMock {
  return {
    hset: jest.fn().mockReturnThis(),
    expire: jest.fn().mockReturnThis(),
    rpush: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue([]),
  };
}

// ---------------------------------------------------------------
// Shared callback type used by ready-event hooks
// ---------------------------------------------------------------
type ReadyCb = () => Promise<void>;

// ---------------------------------------------------------------
// Typed RedisService mock surface
// ---------------------------------------------------------------
type RedisServiceForBatch = {
  redisClient: {
    call: jest.Mock<Promise<unknown>, unknown[]>;
    llen: jest.Mock<Promise<number>, [string]>;
    publish: jest.Mock<Promise<unknown>, [string, string]>;
    pipeline: jest.Mock<PipelineMock, []>;
  };
  subscribeOnReadyEvent: jest.Mock<Promise<void>, [ReadyCb]>;
  unsubscribeOnReadyEvent: jest.Mock<void, [ReadyCb]>;
};

describe('TelemetryBatchService', () => {
  let service: TelemetryBatchService;
  let module: TestingModule;

  let redisService: RedisServiceForBatch;
  let configService: { get: jest.Mock };
  let pipeline: PipelineMock;

  beforeEach(async () => {
    pipeline = createPipelineMock();

    redisService = {
      redisClient: {
        call: jest.fn<Promise<unknown>, unknown[]>(),
        llen: jest.fn<Promise<number>, [string]>(),
        publish: jest.fn<Promise<unknown>, [string, string]>().mockResolvedValue(undefined),
        pipeline: jest.fn<PipelineMock, []>().mockReturnValue(pipeline),
      },
      subscribeOnReadyEvent: jest.fn<Promise<void>, [ReadyCb]>().mockResolvedValue(undefined),
      unsubscribeOnReadyEvent: jest.fn<void, [ReadyCb]>(),
    };

    configService = {
      get: jest.fn().mockImplementation((key: string, defaultValue?: unknown) => {
        if (key === 'TELEMETRY_BATCH_SIZE') return defaultValue ?? 500;
        if (key === 'TELEMETRY_FLUSH_INTERVAL_SEC') return defaultValue ?? 30;
        if (key === 'TELEMETRY_FLUSH_RETRY_TIME') return defaultValue ?? 3;
        return defaultValue;
      }),
    };

    mockGenTelemetryKey.mockReset().mockImplementation((deviceId: string) => `tlq:${deviceId}:fixed`);

    module = await Test.createTestingModule({
      providers: [
        TelemetryBatchService,
        { provide: RedisService, useValue: redisService },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    service = module.get<TelemetryBatchService>(TelemetryBatchService);
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // =========================================================
  // onModuleInit / onModuleDestroy
  // =========================================================
  describe('onModuleInit', () => {
    it('should load config values and register ready callback', async () => {
      await service.onModuleInit();

      expect(configService.get).toHaveBeenCalledWith('TELEMETRY_BATCH_SIZE', 500);
      expect(configService.get).toHaveBeenCalledWith('TELEMETRY_FLUSH_INTERVAL_SEC', 30);
      expect(configService.get).toHaveBeenCalledWith('TELEMETRY_FLUSH_RETRY_TIME', 3);
      expect(redisService.subscribeOnReadyEvent).toHaveBeenCalledWith(expect.any(Function));
      // FT.CREATE is NOT called during onModuleInit; it runs on the ready callback
      expect(redisService.redisClient.call).not.toHaveBeenCalled();
    });

    it('should fallback flushRetryTime to 1 when config value <= 0', async () => {
      configService.get.mockImplementation((key: string, defaultValue?: unknown) => {
        if (key === 'TELEMETRY_FLUSH_RETRY_TIME') return 0;
        return defaultValue;
      });

      await service.onModuleInit();

      expect((service as unknown as { flushRetryTime: number }).flushRetryTime).toBe(1);
    });

    it('should call FT.CREATE when ready callback fires', async () => {
      await service.onModuleInit();
      const cb = redisService.subscribeOnReadyEvent.mock.calls[0][0];
      redisService.redisClient.call.mockResolvedValue('OK');

      await cb();

      expect(redisService.redisClient.call).toHaveBeenCalledWith(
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

    it('should not throw when FT.CREATE fails with "Index already exists"', async () => {
      await service.onModuleInit();
      const cb = redisService.subscribeOnReadyEvent.mock.calls[0][0];
      redisService.redisClient.call.mockRejectedValue(new Error('Index already exists'));

      await expect(cb()).resolves.toBeUndefined();
    });

    it('should not throw on other FT.CREATE errors', async () => {
      await service.onModuleInit();
      const cb = redisService.subscribeOnReadyEvent.mock.calls[0][0];
      redisService.redisClient.call.mockRejectedValue(new Error('some other error'));

      await expect(cb()).resolves.toBeUndefined();
    });
  });

  describe('onModuleDestroy', () => {
    it('should unsubscribe the ready callback', async () => {
      await service.onModuleInit();
      const cb = redisService.subscribeOnReadyEvent.mock.calls[0][0];

      service.onModuleDestroy();

      expect(redisService.unsubscribeOnReadyEvent).toHaveBeenCalledWith(cb);
    });
  });

  // =========================================================
  // saveData
  // =========================================================
  describe('saveData', () => {
    const deviceId = 'dev-1';
    const ts = new Date(1700000000000);
    const data: TelemetryBodyData = { temp: 25, humidity: 60 };
    const redisTimeout = 30 * 2 * 1000;
    const expectedKey = `tlq:${deviceId}:fixed`;

    beforeEach(async () => {
      redisService.redisClient.call.mockResolvedValue('OK');
      redisService.redisClient.llen.mockResolvedValue(0);
      pipeline.exec.mockResolvedValue([
        [null, 'OK'],
        [null, 'OK'],
        [null, 1],
        [null, 'OK'],
        [null, 'OK'],
        [null, 2],
      ]);

      await service.onModuleInit();
    });

    it('should return immediately when data is empty', async () => {
      await expect(service.saveData(deviceId, {}, ts, true)).resolves.toBeUndefined();

      expect(redisService.redisClient.llen).not.toHaveBeenCalled();
      expect(redisService.redisClient.pipeline).not.toHaveBeenCalled();
    });

    it('should throw 429 when queue reaches maxBatchSize and shouldThrow=true', async () => {
      // maxBatchSize = flushBatchSize * 50 = 500 * 50 = 25000
      redisService.redisClient.llen.mockResolvedValue(25000);

      await expect(service.saveData(deviceId, data, ts, true)).rejects.toThrow(HttpException);
      await expect(service.saveData(deviceId, data, ts, true)).rejects.toMatchObject({
        status: HttpStatus.TOO_MANY_REQUESTS,
      });

      expect(redisService.redisClient.pipeline).not.toHaveBeenCalled();
    });

    it('should return silently when queue reaches maxBatchSize and shouldThrow=false', async () => {
      redisService.redisClient.llen.mockResolvedValue(25000);

      await expect(service.saveData(deviceId, data, ts, false)).resolves.toBeUndefined();

      expect(redisService.redisClient.pipeline).not.toHaveBeenCalled();
    });

    it('should save all telemetry records to Redis pipeline', async () => {
      await service.saveData(deviceId, data, ts, true);

      expect(redisService.redisClient.llen).toHaveBeenCalledWith(RedisKey.telemetryQueue);
      expect(redisService.redisClient.pipeline).toHaveBeenCalledTimes(1);

      expect(pipeline.hset).toHaveBeenCalledTimes(2);
      expect(pipeline.expire).toHaveBeenCalledTimes(2);
      expect(pipeline.rpush).toHaveBeenCalledTimes(2);

      expect(pipeline.hset).toHaveBeenNthCalledWith(1, expectedKey, {
        deviceId,
        timestamp: ts.getTime(),
        metricName: 'temp',
        value: JSON.stringify(25),
      });
      expect(pipeline.hset).toHaveBeenNthCalledWith(2, expectedKey, {
        deviceId,
        timestamp: ts.getTime(),
        metricName: 'humidity',
        value: JSON.stringify(60),
      });

      expect(pipeline.expire).toHaveBeenNthCalledWith(1, expectedKey, redisTimeout);
      expect(pipeline.expire).toHaveBeenNthCalledWith(2, expectedKey, redisTimeout);

      expect(pipeline.rpush).toHaveBeenNthCalledWith(1, RedisKey.telemetryQueue, expectedKey);
      expect(pipeline.rpush).toHaveBeenNthCalledWith(2, RedisKey.telemetryQueue, expectedKey);

      expect(pipeline.exec).toHaveBeenCalledTimes(1);
    });

    it('should publish flush event when llen + pairs >= flushBatchSize', async () => {
      // flushBatchSize = 500, pairs = 2 -> llen >= 498 triggers publish
      redisService.redisClient.llen.mockResolvedValue(498);

      await service.saveData(deviceId, data, ts, true);

      expect(redisService.redisClient.publish).toHaveBeenCalledWith('flush-telemetry-chanel', 'flush');
    });

    it('should not publish flush event when queue length is below flushBatchSize', async () => {
      redisService.redisClient.llen.mockResolvedValue(100);

      await service.saveData(deviceId, data, ts, true);

      expect(redisService.redisClient.publish).not.toHaveBeenCalled();
    });

    it('should throw when pipeline returns zero length', async () => {
      pipeline.exec.mockResolvedValue([
        [null, 'OK'],
        [null, 'OK'],
        [null, 0],
      ]);

      await expect(service.saveData(deviceId, data, ts, true)).rejects.toThrow(
        ExceptionMessages.SYSTEM_BUSY_BUFFER_FAILED,
      );
    });

    it('should throw when pipeline returns empty result', async () => {
      pipeline.exec.mockResolvedValue([]);

      await expect(service.saveData(deviceId, data, ts, true)).rejects.toThrow(
        ExceptionMessages.SYSTEM_BUSY_BUFFER_FAILED,
      );
    });

    it('should throw when pipeline returns null', async () => {
      pipeline.exec.mockResolvedValue(null);

      await expect(service.saveData(deviceId, data, ts, true)).rejects.toThrow(
        ExceptionMessages.SYSTEM_BUSY_BUFFER_FAILED,
      );
    });

    it('should throw when pipeline contains an error', async () => {
      pipeline.exec.mockResolvedValue([
        [null, 'OK'],
        [null, 'OK'],
        [null, 1],
        [null, 'OK'],
        [null, 'OK'],
        [new Error('Redis pipeline error'), null],
      ]);

      await expect(service.saveData(deviceId, data, ts, true)).rejects.toThrow(
        ExceptionMessages.SYSTEM_BUSY_BUFFER_FAILED,
      );
    });

    it('should throw when pipeline.exec rejects', async () => {
      pipeline.exec.mockRejectedValue(new Error('Redis connection error'));

      await expect(service.saveData(deviceId, data, ts, true)).rejects.toThrow(
        ExceptionMessages.SYSTEM_BUSY_BUFFER_FAILED,
      );
    });

    it('should call genTelemetryKey once per metric pair', async () => {
      await service.saveData(deviceId, data, ts, true);

      expect(mockGenTelemetryKey).toHaveBeenCalledTimes(2);
      expect(mockGenTelemetryKey).toHaveBeenNthCalledWith(1, deviceId);
      expect(mockGenTelemetryKey).toHaveBeenNthCalledWith(2, deviceId);
    });
  });

  // =========================================================
  // getDataInQueue
  // =========================================================
  describe('getDataInQueue', () => {
    const deviceId = 'dev-1';
    const startTs = 1000;
    const endTs = 2000;
    const metricNames = ['temp', 'humidity'];

    beforeEach(async () => {
      redisService.redisClient.call.mockResolvedValue('OK');
      await service.onModuleInit();
    });

    it('should return {} when FT.SEARCH returns total=0', async () => {
      redisService.redisClient.call.mockResolvedValue(buildSearchResponse([]));

      const result = await service.getDataInQueue(deviceId, metricNames, startTs, endTs, {});
      expect(result).toEqual({});
    });

    it('should return {} when FT.SEARCH returns non-array', async () => {
      redisService.redisClient.call.mockResolvedValue(null);

      const result = await service.getDataInQueue(deviceId, metricNames, startTs, endTs, {});
      expect(result).toEqual({});
    });

    it('should parse results and group by metricName', async () => {
      const ts1 = 1500;
      const ts2 = 1800;
      redisService.redisClient.call.mockResolvedValue(
        buildSearchResponse([
          { deviceId, metricName: 'temp', status: 'ok', timestamp: String(ts1), value: JSON.stringify(25) },
          { deviceId, metricName: 'humidity', status: 'ok', timestamp: String(ts2), value: JSON.stringify(60) },
        ]),
      );

      const result = await service.getDataInQueue(deviceId, metricNames, startTs, endTs, {});

      expect(result).toEqual({
        temp: [{ timestamp: ts1, value: 25 }],
        humidity: [{ timestamp: ts2, value: 60 }],
      });
    });

    it('should filter out records older than dataDeletedAt', async () => {
      const deletedAt = new Date(1600);
      redisService.redisClient.call.mockResolvedValue(
        buildSearchResponse([
          { deviceId, metricName: 'temp', status: 'ok', timestamp: String(1500), value: JSON.stringify(25) },
          { deviceId, metricName: 'temp', status: 'ok', timestamp: String(1800), value: JSON.stringify(26) },
        ]),
      );

      const result = await service.getDataInQueue(deviceId, metricNames, startTs, endTs, { temp: deletedAt });

      expect(result).toEqual({ temp: [{ timestamp: 1800, value: 26 }] });
    });

    it('should build query with metric filter when metricNames provided', async () => {
      redisService.redisClient.call.mockResolvedValue(buildSearchResponse([]));

      await service.getDataInQueue(deviceId, metricNames, startTs, endTs, {});

      expect(redisService.redisClient.call).toHaveBeenCalledWith(
        'FT.SEARCH',
        'idx:telemetry',
        `@deviceId:{${deviceId}} @timestamp:[${startTs} ${endTs}] @metricName:{temp | humidity}`,
      );
    });

    it('should build query without metric filter when metricNames empty', async () => {
      redisService.redisClient.call.mockResolvedValue(buildSearchResponse([]));

      await service.getDataInQueue(deviceId, [], startTs, endTs, {});

      expect(redisService.redisClient.call).toHaveBeenCalledWith(
        'FT.SEARCH',
        'idx:telemetry',
        `@deviceId:{${deviceId}} @timestamp:[${startTs} ${endTs}] `,
      );
    });
  });
});
