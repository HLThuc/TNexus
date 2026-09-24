import { RedisService } from '@/redis/redis.service';
import { processTelemetryRawData } from '@/shared/utils/process-telemetry-data.util';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { TelemetryCachedData, TelemetryCachedSinglelData, TelemetryLatestData } from './dto/telemetry.dto';
import { DeviceLatestMetric } from './entities/device-latest-metric.entity';

@Injectable()
export class DeviceLatestMetricCacheService implements OnModuleInit {
  private logger = new Logger(DeviceLatestMetricCacheService.name);
  private DvLatestMetricCacheTimeout: number = 300_000;
  constructor(
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit() {
    this.DvLatestMetricCacheTimeout = +this.configService.get<number>('DV_LATEST_METRIC_CACHE_TIMEOUT', 300);
    const telemetryFlushInterval = +this.configService.get<number>('TELEMETRY_FLUSH_INTERVAL_SEC', 30);
    if (this.DvLatestMetricCacheTimeout <= telemetryFlushInterval) {
      const errorMsg =
        `[CRITICAL CONFIG ERROR] DV_LATEST_METRIC_CACHE_TIMEOUT (${this.DvLatestMetricCacheTimeout}s) ` +
        `must be GREATER than TELEMETRY_FLUSH_INTERVAL_SEC (${telemetryFlushInterval}s) to prevent serving stale DB data before flush.`;

      this.logger.error(errorMsg);
      process.exit(1);
    }
  }

  /**
   * @description save latest telemetry as cache in redis
   * @param deviceId telemetry device id
   * @param metricName telemetry data key
   * @param value telemetry data
   */
  async saveMulti(deviceId: string, data: TelemetryCachedSinglelData[]): Promise<void> {
    const cacheData: TelemetryCachedData = {};
    data.forEach((item) => {
      const redisKey = `tlcached-${deviceId}-${item.metricName}`;
      cacheData[redisKey] = item;
    });
    await this.redisService.msetObj(cacheData, this.DvLatestMetricCacheTimeout);
  }

  async saveMultiEntity(data: DeviceLatestMetric[]): Promise<void> {
    const cacheData: TelemetryCachedData = {};
    for (const item of data) {
      const itemData: TelemetryCachedSinglelData = {
        timestamp: item.timestamp.getTime(),
        value: processTelemetryRawData(item),
        metricName: item.metricName,
      };
      const key = `tlcached-${item.deviceId}-${item.metricName}`;
      cacheData[key] = itemData;
    }
    await this.redisService.msetObj(cacheData, this.DvLatestMetricCacheTimeout);
  }

  async getMulti(deviceId: string, metricNames: string[]): Promise<{ data: TelemetryLatestData; rest: string[] }> {
    const finalData: TelemetryLatestData = {};
    const redisPipeline = this.redisService.redisClient.pipeline();
    for (const metricName of metricNames) {
      const redisKey = `tlcached-${deviceId}-${metricName}`;
      redisPipeline.get(redisKey);
    }
    const results = await redisPipeline.exec();
    if (results && results.length) {
      results.forEach((res) => {
        const [err, dataStr] = res;
        if (err === null && dataStr !== null) {
          const data = JSON.parse(dataStr as string) as TelemetryCachedSinglelData;
          finalData[data.metricName] = {
            timestamp: data.timestamp,
            value: data.value,
          };
        }
      });
    }
    const restKeys = metricNames.filter((key) => {
      return !(key in finalData);
    });
    return { data: finalData, rest: restKeys };
  }

  async deleteMulti(deviceId: string, keys: string[]): Promise<void> {
    const redisPipeline = this.redisService.redisClient.pipeline();
    for (const key of keys) {
      const redisKey = `tlcached-${deviceId}-${key}`;
      redisPipeline.del(redisKey);
    }
    const results = await redisPipeline.exec();
    if (!results || results.length === 0) return;
    results.forEach((res) => {
      if (res[0]) this.logger.error(`delete device latest metric cache failed: ${res[0]}`);
    });
  }
}
