import { RedisPipelineMock, RedisServiceMock } from '@/redis/constants/redis.data.mock';
import { RedisService } from '@/redis/redis.service';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { TelemetryLatestData } from './constants/telemetry.data';
import { DeviceLatestMetricCacheService } from './device-latest-metric-cache.service';
import { DeviceLatestMetric } from './entities/device-latest-metric.entity';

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
const mockValidateInstance = jest.fn();
const mockProcessTelemetryRawData = jest.fn();

jest.mock('@/shared/utils/common.util', () => ({
  validateInstance: (...args: unknown[]): unknown => mockValidateInstance(...args),
}));

jest.mock('@/shared/utils/process-telemetry-data.util', () => ({
  processTelemetryRawData: (...args: unknown[]): unknown => mockProcessTelemetryRawData(...args),
}));

describe('DeviceLatestMetricCacheService', () => {
  let service: DeviceLatestMetricCacheService;
  let module: TestingModule;

  let redisService: RedisServiceMock & {
    redisClient: RedisServiceMock['redisClient'] & {
      hgetall: jest.Mock;
      hdel: jest.Mock;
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
    lrange: jest.fn<RedisPipelineMock, [string, number, number]>(),
    ltrim: jest.fn<RedisPipelineMock, [string, number, number]>(),
  };

  const deviceId = 'dev-1';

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
        pipeline: jest.fn<RedisPipelineMock, []>().mockReturnValue(mockPipeline),
      },
      publish: jest.fn<Promise<unknown>, [string, string]>(),
    };

    configService = {
      get: jest.fn().mockImplementation((key: string, defaultValue?: unknown) => {
        if (key === 'DV_LATEST_METRIC_CACHE_TIMEOUT') return defaultValue ?? 300;
        if (key === 'TELEMETRY_FLUSH_INTERVAL_SEC') return defaultValue ?? 30;
        return defaultValue;
      }),
    };

    module = await Test.createTestingModule({
      providers: [
        DeviceLatestMetricCacheService,
        { provide: RedisService, useValue: redisService },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    service = module.get<DeviceLatestMetricCacheService>(DeviceLatestMetricCacheService);

    mockValidateInstance.mockReset().mockImplementation((_dto, value: unknown) => value);
    mockProcessTelemetryRawData.mockReset().mockReturnValue('processed');
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // =========================================================
  // onModuleInit
  // =========================================================
  describe('onModuleInit', () => {
    it('should load config values without exiting when valid', () => {
      configService.get.mockImplementation((key: string, defaultValue?: unknown) => {
        if (key === 'DV_LATEST_METRIC_CACHE_TIMEOUT') return 300;
        if (key === 'TELEMETRY_FLUSH_INTERVAL_SEC') return 30;
        return defaultValue;
      });
      const exitSpy = jest.spyOn(process, 'exit').mockImplementation((() => undefined) as never);

      service.onModuleInit();

      expect(exitSpy).not.toHaveBeenCalled();
    });

    it('should call process.exit(1) when cache timeout <= flush interval', () => {
      configService.get.mockImplementation((key: string, defaultValue?: unknown) => {
        if (key === 'DV_LATEST_METRIC_CACHE_TIMEOUT') return 10;
        if (key === 'TELEMETRY_FLUSH_INTERVAL_SEC') return 30;
        return defaultValue;
      });
      const exitSpy = jest.spyOn(process, 'exit').mockImplementation((() => undefined) as never);

      service.onModuleInit();

      expect(exitSpy).toHaveBeenCalledWith(1);
    });

    it('should treat cache timeout equal to flush interval as invalid', () => {
      configService.get.mockImplementation((key: string, defaultValue?: unknown) => {
        if (key === 'DV_LATEST_METRIC_CACHE_TIMEOUT') return 30;
        if (key === 'TELEMETRY_FLUSH_INTERVAL_SEC') return 30;
        return defaultValue;
      });
      const exitSpy = jest.spyOn(process, 'exit').mockImplementation((() => undefined) as never);

      service.onModuleInit();

      expect(exitSpy).toHaveBeenCalledWith(1);
    });
  });

  // =========================================================
  // saveMulti
  // =========================================================
  describe('saveMulti', () => {
    it('should hset each metric and hexpire with all field names', async () => {
      const data: TelemetryLatestData = {
        temp: { timestamp: 1000, value: 25 },
        humidity: { timestamp: 2000, value: 60 },
      };

      await service.saveMulti(deviceId, data);

      const hKey = RedisKey.deviceLatestMetric(deviceId);
      expect(mockPipeline.hset).toHaveBeenCalledWith(hKey, {
        temp: JSON.stringify({ timestamp: 1000, value: 25 }),
        humidity: JSON.stringify({ timestamp: 2000, value: 60 }),
      });
      expect(mockPipeline.hexpire).toHaveBeenCalledWith(hKey, 300_000, 'FIELDS', 2, 'temp', 'humidity');
      expect(mockPipeline.exec).toHaveBeenCalled();
    });

    it('should return early when data is empty without touching redis', async () => {
      await expect(service.saveMulti(deviceId, {})).resolves.toBeUndefined();

      expect(mockPipeline.hset).not.toHaveBeenCalled();
      expect(mockPipeline.hexpire).not.toHaveBeenCalled();
      expect(mockPipeline.exec).not.toHaveBeenCalled();
    });
  });

  // =========================================================
  // saveMultiEntity
  // =========================================================
  describe('saveMultiEntity', () => {
    it('should return early when data is empty', async () => {
      await service.saveMultiEntity([]);

      expect(mockPipeline.hset).not.toHaveBeenCalled();
      expect(mockPipeline.exec).not.toHaveBeenCalled();
    });

    it('should serialize each entity and hexpire with field names', async () => {
      const now = new Date(1700000000000);
      const entities = [
        {
          deviceId,
          metricName: 'temp',
          timestamp: now,
          valueType: 'number',
          value: '25',
        },
        {
          deviceId,
          metricName: 'humidity',
          timestamp: now,
          valueType: 'number',
          value: '60',
        },
      ] as unknown as DeviceLatestMetric[];
      mockProcessTelemetryRawData.mockReturnValueOnce(25).mockReturnValueOnce(60);

      await service.saveMultiEntity(entities);

      const hKey = RedisKey.deviceLatestMetric(deviceId);
      expect(mockProcessTelemetryRawData).toHaveBeenCalledTimes(2);
      expect(mockPipeline.hset).toHaveBeenCalledWith(hKey, {
        temp: JSON.stringify({ timestamp: now.getTime(), value: 25 }),
        humidity: JSON.stringify({ timestamp: now.getTime(), value: 60 }),
      });
      expect(mockPipeline.hexpire).toHaveBeenCalledWith(hKey, 300_000, 'FIELDS', 2, 'temp', 'humidity');
      expect(mockPipeline.exec).toHaveBeenCalled();
    });
  });

  // =========================================================
  // getMulti
  // =========================================================
  describe('getMulti', () => {
    it('should return all cached data when metricNames is empty', async () => {
      redisService.redisClient.hgetall.mockResolvedValue({
        temp: JSON.stringify({ timestamp: 1000, value: 25 }),
        humidity: JSON.stringify({ timestamp: 2000, value: 60 }),
      });

      const result = await service.getMulti(deviceId, []);

      expect(result).toEqual({
        data: {
          temp: { timestamp: 1000, value: 25 },
          humidity: { timestamp: 2000, value: 60 },
        },
        rest: [],
      });
      expect(mockValidateInstance).toHaveBeenCalledTimes(2);
    });

    it('should return only requested cached metrics and rest keys for missing', async () => {
      redisService.redisClient.hgetall.mockResolvedValue({
        temp: JSON.stringify({ timestamp: 1000, value: 25 }),
      });

      const result = await service.getMulti(deviceId, ['temp', 'humidity']);

      expect(result).toEqual({
        data: {
          temp: { timestamp: 1000, value: 25 },
        },
        rest: ['humidity'],
      });
    });

    it('should return empty data and all rest keys when no cache hit', async () => {
      redisService.redisClient.hgetall.mockResolvedValue({});

      const result = await service.getMulti(deviceId, ['temp', 'humidity']);

      expect(result).toEqual({
        data: {},
        rest: ['temp', 'humidity'],
      });
    });

    it('should use validateInstance to parse cached values', async () => {
      const raw = { timestamp: 1000, value: 25 };
      redisService.redisClient.hgetall.mockResolvedValue({
        temp: JSON.stringify(raw),
      });
      mockValidateInstance.mockReturnValue({ ...raw, validated: true });

      const result = await service.getMulti(deviceId, ['temp']);

      expect(mockValidateInstance).toHaveBeenCalledWith(
        expect.any(Function), // TelemetryHistorySingleDto class
        raw,
      );
      expect(result.data.temp).toEqual({ ...raw, validated: true });
    });

    it('should use hKey derived from deviceId', async () => {
      redisService.redisClient.hgetall.mockResolvedValue({});

      await service.getMulti(deviceId, ['temp']);

      expect(redisService.redisClient.hgetall).toHaveBeenCalledWith(RedisKey.deviceLatestMetric(deviceId));
    });
  });

  // =========================================================
  // deleteMulti
  // =========================================================
  describe('deleteMulti', () => {
    it('should return early when keys is empty', async () => {
      await service.deleteMulti(deviceId, []);

      expect(redisService.redisClient.hdel).not.toHaveBeenCalled();
    });

    it('should hdel with hKey and all keys', async () => {
      await service.deleteMulti(deviceId, ['temp', 'humidity']);

      expect(redisService.redisClient.hdel).toHaveBeenCalledWith(
        RedisKey.deviceLatestMetric(deviceId),
        'temp',
        'humidity',
      );
    });
  });
});
