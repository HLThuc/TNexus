import { RedisService } from '@/redis/redis.service';
import { processTelemetryRawData } from '@/shared/utils/process-telemetry-data.util';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { TelemetryCachedData, TelemetryCachedSinglelData, TelemetryHistoryData } from './dto/telemetry.dto';
import { DeviceLatestMetric } from './entities/device-latest-metric.entity';

@Injectable()
export class DeviceLatestMetricCacheService implements OnModuleInit {
  private logger = new Logger(DeviceLatestMetricCacheService.name);
  private TelemetryCacheTimeout: number = 300_000;
  constructor(
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit() {
    this.TelemetryCacheTimeout = this.configService.get<number>('TELEMETRY_FLUSH_INTERVAL_SEC', 5) * 20;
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
      const redisKey = `tlcached-${deviceId}-${item.key}`;
      cacheData[redisKey] = item;
    });
    await this.redisService.msetObj(cacheData, this.TelemetryCacheTimeout);
  }

  async saveMultiEntity(data: DeviceLatestMetric[]): Promise<void> {
    const cacheData: TelemetryCachedData = {};
    for (const item of data) {
      const itemData: TelemetryCachedSinglelData = {
        timestamp: item.timestamp,
        value: processTelemetryRawData(item),
        key: item.metricName,
      };
      const key = `tlcached-${item.deviceId}-${item.metricName}`;
      cacheData[key] = itemData;
    }
    await this.redisService.msetObj(cacheData, this.TelemetryCacheTimeout);
  }

  async getMulti(deviceId: string, keys: string[]): Promise<{ data: TelemetryHistoryData; restKeys: string[] }> {
    const finalData: TelemetryHistoryData = {};
    const redisPipeline = this.redisService.getPipeline();
    for (const key of keys) {
      const redisKey = `tlcached-${deviceId}-${key}`;
      redisPipeline.get(redisKey);
    }
    const results = await redisPipeline.exec();
    if (results && results.length) {
      results.forEach((res) => {
        const [err, dataStr] = res;
        if (err === null && dataStr !== null) {
          const data = JSON.parse(dataStr as string) as TelemetryCachedSinglelData;
          finalData[data.key] = [
            {
              timestamp: data.timestamp,
              value: data.value,
            },
          ];
        }
      });
    }
    const restKeys = keys.filter((key) => finalData[key]);
    return { data: finalData, restKeys: restKeys };
  }
}
