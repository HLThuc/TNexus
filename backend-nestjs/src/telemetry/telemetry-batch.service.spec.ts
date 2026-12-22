import { RedisService } from '@/redis/redis.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { TelemetryBodyData } from './constants/telemetry.data';
import { TelemetryBatchService } from './telemetry-batch.service';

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
// Typed RedisService mock surface
// ---------------------------------------------------------------
type RedisServiceForBatch = {
  redisTlClient: {
    call: jest.Mock<Promise<unknown>, unknown[]>;
    llen: jest.Mock<Promise<number>, [string]>;
    pipeline: jest.Mock<PipelineMock, []>;
  };
  publish: jest.Mock<Promise<void>, [string, string]>;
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
      redisTlClient: {
        call: jest.fn<Promise<unknown>, unknown[]>(),
        llen: jest.fn<Promise<number>, [string]>(),
        pipeline: jest.fn<PipelineMock, []>().mockReturnValue(pipeline),
      },
      publish: jest.fn<Promise<void>, [string, string]>().mockResolvedValue(undefined),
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
  // onModuleInit
  // =========================================================
  describe('onModuleInit', () => {
    it('should load config values from ConfigService', () => {
      service.onModuleInit();

      expect(configService.get).toHaveBeenCalledWith('TELEMETRY_BATCH_SIZE', 500);
      expect(configService.get).toHaveBeenCalledWith('TELEMETRY_FLUSH_INTERVAL_SEC', 30);
      expect(configService.get).toHaveBeenCalledWith('TELEMETRY_FLUSH_RETRY_TIME', 3);
    });

    it('should compute maxBatchSize as flushBatchSize * 50', () => {
      configService.get.mockImplementation((key: string, defaultValue?: unknown) => {
        if (key === 'TELEMETRY_BATCH_SIZE') return 100;
        return defaultValue;
      });

      service.onModuleInit();

      expect((service as unknown as { flushBatchSize: number }).flushBatchSize).toBe(100);
      expect((service as unknown as { maxBatchSize: number }).maxBatchSize).toBe(5000);
    });

    it('should fallback flushRetryTime to 1 when config value <= 0', () => {
      configService.get.mockImplementation((key: string, defaultValue?: unknown) => {
        if (key === 'TELEMETRY_FLUSH_RETRY_TIME') return 0;
        return defaultValue;
      });

      service.onModuleInit();

      expect((service as unknown as { flushRetryTime: number }).flushRetryTime).toBe(1);
    });

    it('should not call Redis during onModuleInit', () => {
      service.onModuleInit();

      expect(redisService.redisTlClient.call).not.toHaveBeenCalled();
      expect(redisService.redisTlClient.pipeline).not.toHaveBeenCalled();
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

    beforeEach(() => {
      service.onModuleInit();

      redisService.redisTlClient.llen.mockResolvedValue(0);
      pipeline.exec.mockResolvedValue([
        [null, 'OK'],
        [null, 'OK'],
        [null, 1],
        [null, 'OK'],
        [null, 'OK'],
        [null, 2],
      ]);
    });

    it('should return immediately when data is empty', async () => {
      await expect(service.saveData(deviceId, {}, ts, true)).resolves.toBeUndefined();

      expect(redisService.redisTlClient.llen).not.toHaveBeenCalled();
      expect(redisService.redisTlClient.pipeline).not.toHaveBeenCalled();
    });

    it('should throw 503 when queue reaches maxBatchSize and shouldThrow=true', async () => {
      // maxBatchSize = flushBatchSize * 50 = 500 * 50 = 25000
      redisService.redisTlClient.llen.mockResolvedValue(25000);

      const promise = service.saveData(deviceId, data, ts, true);

      await expect(promise).rejects.toBeInstanceOf(HttpException);
      await expect(promise).rejects.toMatchObject({
        status: HttpStatus.SERVICE_UNAVAILABLE,
      });

      expect(redisService.redisTlClient.pipeline).not.toHaveBeenCalled();
    });

    it('should return silently when queue reaches maxBatchSize and shouldThrow=false', async () => {
      redisService.redisTlClient.llen.mockResolvedValue(25000);

      await expect(service.saveData(deviceId, data, ts, false)).resolves.toBeUndefined();

      expect(redisService.redisTlClient.pipeline).not.toHaveBeenCalled();
    });

    it('should save all telemetry records to Redis pipeline', async () => {
      await service.saveData(deviceId, data, ts, true);

      expect(redisService.redisTlClient.llen).toHaveBeenCalledWith(RedisKey.telemetryQueue);
      expect(redisService.redisTlClient.pipeline).toHaveBeenCalledTimes(1);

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

    it('should publish flush event via redisService.publish when threshold reached', async () => {
      // flushBatchSize = 500, pairs = 2 -> llen >= 498 triggers publish
      redisService.redisTlClient.llen.mockResolvedValue(498);

      await service.saveData(deviceId, data, ts, true);

      expect(redisService.publish).toHaveBeenCalledWith('flush-telemetry-chanel', 'flush');
    });

    it('should not publish flush event when queue length is below flushBatchSize', async () => {
      redisService.redisTlClient.llen.mockResolvedValue(100);

      await service.saveData(deviceId, data, ts, true);

      expect(redisService.publish).not.toHaveBeenCalled();
    });

    it('should throttle flush publish within 500ms window', async () => {
      redisService.redisTlClient.llen.mockResolvedValue(498);

      await service.saveData(deviceId, data, ts, true);
      await service.saveData(deviceId, data, ts, true);

      expect(redisService.publish).toHaveBeenCalledTimes(1);
    });

    it('should publish again after 500ms has elapsed', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date(1700000000000));

      redisService.redisTlClient.llen.mockResolvedValue(498);

      await service.saveData(deviceId, data, ts, true);
      expect(redisService.publish).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(600);
      await service.saveData(deviceId, data, ts, true);

      expect(redisService.publish).toHaveBeenCalledTimes(2);
      jest.useRealTimers();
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

    beforeEach(() => {
      service.onModuleInit();
    });

    it('should return {} when FT.SEARCH returns total=0', async () => {
      redisService.redisTlClient.call.mockResolvedValue(buildSearchResponse([]));

      const result = await service.getDataInQueue(deviceId, metricNames, startTs, endTs, {});
      expect(result).toEqual({});
    });

    it('should return {} when FT.SEARCH returns non-array', async () => {
      redisService.redisTlClient.call.mockResolvedValue(null);

      const result = await service.getDataInQueue(deviceId, metricNames, startTs, endTs, {});
      expect(result).toEqual({});
    });

    it('should parse results and group by metricName', async () => {
      const ts1 = 1500;
      const ts2 = 1800;
      redisService.redisTlClient.call.mockResolvedValue(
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
      redisService.redisTlClient.call.mockResolvedValue(
        buildSearchResponse([
          { deviceId, metricName: 'temp', status: 'ok', timestamp: String(1500), value: JSON.stringify(25) },
          { deviceId, metricName: 'temp', status: 'ok', timestamp: String(1800), value: JSON.stringify(26) },
        ]),
      );

      const result = await service.getDataInQueue(deviceId, metricNames, startTs, endTs, { temp: deletedAt });

      expect(result).toEqual({ temp: [{ timestamp: 1800, value: 26 }] });
    });

    it('should keep records when dataDeletedAt is older than record timestamp', async () => {
      const deletedAt = new Date(1000);
      redisService.redisTlClient.call.mockResolvedValue(
        buildSearchResponse([
          { deviceId, metricName: 'temp', status: 'ok', timestamp: String(1500), value: JSON.stringify(25) },
        ]),
      );

      const result = await service.getDataInQueue(deviceId, metricNames, startTs, endTs, { temp: deletedAt });

      expect(result).toEqual({ temp: [{ timestamp: 1500, value: 25 }] });
    });

    it('should build query with metric filter when metricNames provided', async () => {
      redisService.redisTlClient.call.mockResolvedValue(buildSearchResponse([]));

      await service.getDataInQueue(deviceId, metricNames, startTs, endTs, {});

      expect(redisService.redisTlClient.call).toHaveBeenCalledWith(
        'FT.SEARCH',
        'idx:telemetry',
        `@deviceId:{${deviceId}} @timestamp:[${startTs} ${endTs}] @metricName:{temp | humidity}`,
      );
    });

    it('should build query without metric filter when metricNames empty', async () => {
      redisService.redisTlClient.call.mockResolvedValue(buildSearchResponse([]));

      await service.getDataInQueue(deviceId, [], startTs, endTs, {});

      expect(redisService.redisTlClient.call).toHaveBeenCalledWith(
        'FT.SEARCH',
        'idx:telemetry',
        `@deviceId:{${deviceId}} @timestamp:[${startTs} ${endTs}] `,
      );
    });
  });
});
