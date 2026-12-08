import { RedisPipelineMock, RedisServiceMock } from '@/redis/constants/redis.data.mock';
import { RedisService } from '@/redis/redis.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { RedisKey } from '@/shared/utils/redis.const.util';
import { HttpException, HttpStatus, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { TelemetryBodyData } from './constants/telemetry.data';
import { TelemetryBatchService } from './telemetry-batch.service';

/**
 * Build a RediSearch FT.SEARCH response in the flat-array format.
 * Shape: ['total_results', n, 'results', [result1, result2, ...]]
 * Each result: ['id', 'some-id', 'extra_attributes', [k1, v1, k2, v2, ...]]
 */
function buildSearchResponse(items: Array<Record<string, string>>): unknown[] {
  const rawResults = items.map((item) => {
    const extraAttrs: string[] = [];
    for (const [k, v] of Object.entries(item)) {
      extraAttrs.push(k, v);
    }
    return ['id', 'some-id', 'extra_attributes', extraAttrs];
  });
  return ['total_results', items.length, 'results', rawResults];
}

const mockRandomUUID = jest.fn();

jest.mock('crypto', () => {
  const actual: Record<string, unknown> = jest.requireActual('crypto');
  return {
    ...actual,
    randomUUID: (...args: unknown[]): unknown => mockRandomUUID(...args),
  };
});

describe('TelemetryBatchService', () => {
  let service: TelemetryBatchService;
  let module: TestingModule;

  let redisService: RedisServiceMock & {
    redisClient: RedisServiceMock['redisClient'] & {
      call: jest.Mock;
      llen: jest.Mock;
      publish: jest.Mock;
    };
  };
  let configService: { get: jest.Mock };

  const mockPipeline = {
    del: jest.fn().mockReturnThis(),
    hset: jest.fn().mockReturnThis(),
    hexpire: jest.fn().mockReturnThis(),
    expire: jest.fn().mockReturnThis(),
    setex: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue([]),
    rpush: jest.fn().mockReturnThis(),
    lrange: jest.fn<RedisPipelineMock, [string, number, number]>(),
    ltrim: jest.fn<RedisPipelineMock, [string, number, number]>(),
  };

  beforeEach(async () => {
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
        llen: jest.fn<Promise<number>, [string]>(),
        pipeline: jest.fn<RedisPipelineMock, []>().mockReturnValue(mockPipeline),
        call: jest.fn<Promise<unknown>, unknown[]>(),
        publish: jest.fn<Promise<unknown>, [string, string]>(),
      },
      publish: jest.fn<Promise<unknown>, [string, string]>(),
    };

    configService = {
      get: jest.fn().mockImplementation((key: string, defaultValue?: unknown) => {
        if (key === 'TELEMETRY_BATCH_SIZE') return defaultValue ?? 500;
        if (key === 'TELEMETRY_FLUSH_INTERVAL_SEC') return defaultValue ?? 30;
        if (key === 'TELEMETRY_FLUSH_RETRY_TIME') return defaultValue ?? 3;
        return defaultValue;
      }),
    };

    mockRandomUUID.mockReset().mockReturnValue('fixed-uuid');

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
    it('should load config values and create RediSearch index', async () => {
      redisService.redisClient.call.mockResolvedValue('OK');

      await service.onModuleInit();

      expect(configService.get).toHaveBeenCalledWith('TELEMETRY_BATCH_SIZE', 500);
      expect(configService.get).toHaveBeenCalledWith('TELEMETRY_FLUSH_INTERVAL_SEC', 30);
      expect(configService.get).toHaveBeenCalledWith('TELEMETRY_FLUSH_RETRY_TIME', 3);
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

    it('should not throw when index already exists', async () => {
      redisService.redisClient.call.mockRejectedValue(new Error('Index already exists'));

      await expect(service.onModuleInit()).resolves.toBeUndefined();
    });

    it('should log but not throw on other FT.CREATE errors', async () => {
      redisService.redisClient.call.mockRejectedValue(new Error('some other error'));

      await expect(service.onModuleInit()).resolves.toBeUndefined();
    });

    it('should fallback flushRetryTime to 1 when config value <= 0', async () => {
      configService.get.mockImplementation((key: string, defaultValue?: unknown) => {
        if (key === 'TELEMETRY_FLUSH_RETRY_TIME') return 0;
        return defaultValue;
      });
      redisService.redisClient.call.mockResolvedValue('OK');

      await service.onModuleInit();

      expect((service as unknown as { flushRetryTime: number }).flushRetryTime).toBe(1);
    });
  });

  // =========================================================
  // saveData
  // =========================================================

  describe('saveData', () => {
    const deviceId = 'dev-1';
    const ts = new Date(1700000000000);
    const data: TelemetryBodyData = {
      temp: 25,
      humidity: 60,
    };

    const redisTimeout = 30 * 2 * 1000;

    beforeEach(async () => {
      redisService.redisClient.call.mockResolvedValue('OK');
      redisService.redisClient.llen.mockResolvedValue(0);

      mockPipeline.exec.mockResolvedValue([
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
      redisService.redisClient.llen.mockResolvedValue(25000);

      await expect(service.saveData(deviceId, data, ts, true)).rejects.toThrow(
        new HttpException(
          'System is currently experiencing high load. Please retry later.',
          HttpStatus.TOO_MANY_REQUESTS,
        ),
      );

      expect(redisService.redisClient.pipeline).not.toHaveBeenCalled();
    });

    it('should return silently when queue reaches maxBatchSize and shouldThrow=false', async () => {
      redisService.redisClient.llen.mockResolvedValue(25000);

      await expect(service.saveData(deviceId, data, ts, false)).resolves.toBeUndefined();

      expect(redisService.redisClient.pipeline).not.toHaveBeenCalled();
    });

    it('should save all telemetry records to Redis pipeline', async () => {
      mockRandomUUID.mockReturnValueOnce('uuid-1').mockReturnValueOnce('uuid-2');

      await service.saveData(deviceId, data, ts, true);

      const expectedKey1 = `tlq:${deviceId}uuid-1`;
      const expectedKey2 = `tlq:${deviceId}uuid-2`;

      expect(redisService.redisClient.llen).toHaveBeenCalledWith(RedisKey.telemetryQueue);
      expect(redisService.redisClient.pipeline).toHaveBeenCalledTimes(1);

      expect(mockPipeline.hset).toHaveBeenCalledTimes(2);
      expect(mockPipeline.expire).toHaveBeenCalledTimes(2);
      expect(mockPipeline.rpush).toHaveBeenCalledTimes(2);

      expect(mockPipeline.hset).toHaveBeenNthCalledWith(1, expectedKey1, {
        deviceId,
        timestamp: ts.getTime(),
        metricName: 'temp',
        value: JSON.stringify(25),
      });

      expect(mockPipeline.hset).toHaveBeenNthCalledWith(2, expectedKey2, {
        deviceId,
        timestamp: ts.getTime(),
        metricName: 'humidity',
        value: JSON.stringify(60),
      });

      expect(mockPipeline.expire).toHaveBeenNthCalledWith(1, expectedKey1, redisTimeout);

      expect(mockPipeline.expire).toHaveBeenNthCalledWith(2, expectedKey2, redisTimeout);

      expect(mockPipeline.rpush).toHaveBeenNthCalledWith(1, RedisKey.telemetryQueue, expectedKey1);

      expect(mockPipeline.rpush).toHaveBeenNthCalledWith(2, RedisKey.telemetryQueue, expectedKey2);

      expect(mockPipeline.exec).toHaveBeenCalledTimes(1);
    });

    it('should publish flush event when queue length reaches flushBatchSize', async () => {
      redisService.redisClient.llen.mockResolvedValue(498);

      mockPipeline.exec.mockResolvedValue([
        [null, 'OK'],
        [null, 'OK'],
        [null, 499],
        [null, 'OK'],
        [null, 'OK'],
        [null, 500],
      ]);

      await service.saveData(deviceId, data, ts, true);

      expect(redisService.redisClient.publish).toHaveBeenCalledWith('flush-telemetry-chanel', 'flush');
    });

    it('should not publish flush event when queue length is below flushBatchSize', async () => {
      redisService.redisClient.llen.mockResolvedValue(100);

      await service.saveData(deviceId, data, ts, true);

      expect(redisService.redisClient.publish).not.toHaveBeenCalled();
    });

    it('should throw InternalServerErrorException when pipeline returns zero length', async () => {
      mockPipeline.exec.mockResolvedValue([
        [null, 'OK'],
        [null, 'OK'],
        [null, 0],
      ]);

      await expect(service.saveData(deviceId, data, ts, true)).rejects.toThrow(
        new InternalServerErrorException(ExceptionMessages.SYSTEM_BUSY_BUFFER_FAILED),
      );
    });

    it('should throw InternalServerErrorException when pipeline returns empty result', async () => {
      mockPipeline.exec.mockResolvedValue([]);

      await expect(service.saveData(deviceId, data, ts, true)).rejects.toThrow(
        ExceptionMessages.SYSTEM_BUSY_BUFFER_FAILED,
      );
    });

    it('should throw InternalServerErrorException when pipeline returns null', async () => {
      mockPipeline.exec.mockResolvedValue(null);

      await expect(service.saveData(deviceId, data, ts, true)).rejects.toThrow(
        ExceptionMessages.SYSTEM_BUSY_BUFFER_FAILED,
      );
    });

    it('should throw InternalServerErrorException when pipeline contains an error', async () => {
      mockPipeline.exec.mockResolvedValue([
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

    it('should throw InternalServerErrorException when pipeline execution rejects', async () => {
      mockPipeline.exec.mockRejectedValue(new Error('Redis connection error'));

      await expect(service.saveData(deviceId, data, ts, true)).rejects.toThrow(
        ExceptionMessages.SYSTEM_BUSY_BUFFER_FAILED,
      );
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
          {
            deviceId,
            metricName: 'temp',
            status: 'ok',
            timestamp: String(ts1),
            value: JSON.stringify(25),
          },
          {
            deviceId,
            metricName: 'humidity',
            status: 'ok',
            timestamp: String(ts2),
            value: JSON.stringify(60),
          },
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
          {
            deviceId,
            metricName: 'temp',
            status: 'ok',
            timestamp: String(1500), // < deletedAt -> filtered
            value: JSON.stringify(25),
          },
          {
            deviceId,
            metricName: 'temp',
            status: 'ok',
            timestamp: String(1800), // > deletedAt -> kept
            value: JSON.stringify(26),
          },
        ]),
      );

      const result = await service.getDataInQueue(deviceId, metricNames, startTs, endTs, {
        temp: deletedAt,
      });

      expect(result).toEqual({
        temp: [{ timestamp: 1800, value: 26 }],
      });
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
