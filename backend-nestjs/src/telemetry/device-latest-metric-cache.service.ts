import { RedisService } from '@/redis/redis.service';
import { validateInstance } from '@/shared/utils/common.util';
import { processTelemetryRawData } from '@/shared/utils/process-telemetry-data.util';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TelemetryLatestData } from './constants/telemetry.data';
import { TelemetryHistorySingleDto } from './dto/telemetry.dto';
import { DeviceLatestMetric } from './entities/device-latest-metric.entity';

/**
 * @description Service for caching latest telemetry metrics in Redis
 * This service handles saving, retrieving and deleting latest telemetry data
 * for devices using Redis as the cache store.
 */
@Injectable()
export class DeviceLatestMetricCacheService implements OnModuleInit {
  private logger = new Logger(DeviceLatestMetricCacheService.name);

  /**
   * @description Timeout value for Redis hash expiration in milliseconds
   * This determines how long cached telemetry data remains valid before expiry
   */
  private DvLatestMetricCacheTimeout: number = 300_000;

  constructor(
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit() {
    this.DvLatestMetricCacheTimeout = +this.configService.get<number>('DV_LATEST_METRIC_CACHE_TIMEOUT', 300);
    const telemetryFlushInterval = +this.configService.get<number>('TELEMETRY_FLUSH_INTERVAL_SEC', 30);

    // Validate configuration to prevent stale data serving
    if (this.DvLatestMetricCacheTimeout <= telemetryFlushInterval) {
      const errorMsg =
        `[CRITICAL CONFIG ERROR] DV_LATEST_METRIC_CACHE_TIMEOUT (${this.DvLatestMetricCacheTimeout}s) ` +
        `must be GREATER than TELEMETRY_FLUSH_INTERVAL_SEC (${telemetryFlushInterval}s) to prevent serving stale DB data before flush.`;

      this.logger.error(errorMsg);
      process.exit(1);
    }
  }

  /**
   * @description Save multiple telemetry metrics as cache in Redis
   * @param deviceId The device identifier for which to save metrics
   * @param data Object containing metric names and their latest values
   */
  async saveMulti(deviceId: string, data: TelemetryLatestData): Promise<void> {
    const redisPipeline = this.redisService.redisClient.pipeline();
    const metricNames: string[] = [];
    const hKey = RedisKey.deviceLatestMetric(deviceId);
    const obj: Record<string, string> = {};

    // Process each telemetry metric and prepare for Redis storage
    for (const [metricName, val] of Object.entries(data)) {
      obj[metricName] = JSON.stringify({
        timestamp: val.timestamp,
        value: val.value,
      });
      metricNames.push(metricName);
    }

    if (!metricNames.length) return;

    // Execute Redis pipeline to store data and set expiration
    redisPipeline.hset(hKey, obj);
    redisPipeline.hexpire(hKey, this.DvLatestMetricCacheTimeout, 'FIELDS', metricNames.length, ...metricNames);
    await redisPipeline.exec();
  }

  /**
   * @description Save multiple telemetry metrics as cache in Redis from entity objects
   * @param data Array of DeviceLatestMetric entities to save
   */
  async saveMultiEntity(data: DeviceLatestMetric[]): Promise<void> {
    if (!data.length) return;

    const deviceId = data[0].deviceId;
    const hKey = RedisKey.deviceLatestMetric(deviceId);
    const obj: Record<string, string> = {};
    const redisPipeline = this.redisService.redisClient.pipeline();
    const metricNames: string[] = [];

    // Process each entity and prepare for Redis storage
    data.forEach((item) => {
      obj[item.metricName] = JSON.stringify({
        timestamp: item.timestamp.getTime(),
        value: processTelemetryRawData(item),
      });
      metricNames.push(item.metricName);
    });

    // Execute Redis pipeline to store data and set expiration
    redisPipeline.hset(hKey, obj);
    redisPipeline.hexpire(hKey, this.DvLatestMetricCacheTimeout, 'FIELDS', metricNames.length, ...metricNames);
    await redisPipeline.exec();
  }

  /**
   * @description Retrieve multiple telemetry metrics from Redis cache
   * @param deviceId The device identifier for which to retrieve metrics
   * @param metricNames Array of metric names to retrieve
   * @returns Object containing cached data and remaining keys not found in cache
   */
  async getMulti(deviceId: string, metricNames: string[]): Promise<{ data: TelemetryLatestData; rest: string[] }> {
    const cachedData: TelemetryLatestData = {};
    const hKey = RedisKey.deviceLatestMetric(deviceId);

    // Retrieve all cached metrics for the device
    const redisRes = await this.redisService.redisClient.hgetall(hKey);

    // Prepare set of keys to track which ones are missing from cache
    const restKeys = metricNames.reduce(
      (acc, item) => {
        acc[item] = true;
        return acc;
      },
      {} as Record<string, boolean>,
    );

    // Parse cached data into proper format
    Object.entries(redisRes).forEach(([metricName, val]) => {
      cachedData[metricName] = validateInstance(TelemetryHistorySingleDto, JSON.parse(val));
    });

    const finalData: TelemetryLatestData = {};

    if (!metricNames.length) return { data: cachedData, rest: [] };

    // Filter results to only include requested metrics that exist in cache
    metricNames.forEach((name) => {
      if (name in redisRes) {
        delete restKeys[name];
        finalData[name] = cachedData[name];
      }
    });

    return { data: finalData, rest: Object.keys(restKeys) };
  }

  /**
   * @description Delete multiple telemetry metrics from Redis cache
   * @param deviceId The device identifier for which to delete metrics
   * @param keys Array of metric names to delete
   */
  async deleteMulti(deviceId: string, keys: string[]): Promise<void> {
    if (!keys.length) return;

    const hKey = RedisKey.deviceLatestMetric(deviceId);
    await this.redisService.redisClient.hdel(hKey, ...keys);
  }
}
