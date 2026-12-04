import { RedisService } from '@/redis/redis.service';
import { validateInstance } from '@/shared/utils/common.util';
import { processTelemetryRawData } from '@/shared/utils/process-telemetry-data.util';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TelemetryLatestData } from './constants/telemetry.data';
import { TelemetryHistorySingleDto } from './dto/telemetry.dto';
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
  async saveMulti(deviceId: string, data: TelemetryLatestData): Promise<void> {
    const redisPipeline = this.redisService.redisClient.pipeline();
    const metricNames: string[] = [];
    const hKey = `dvltmetric-cache-${deviceId}`;
    const obj: Record<string, string> = {};
    for (const [metricName, val] of Object.entries(data)) {
      obj[metricName] = JSON.stringify({
        timestamp: val.timestamp,
        value: val.value,
      });
      metricNames.push(metricName);
    }
    if (!metricNames.length) return;
    redisPipeline.hset(hKey, obj);
    redisPipeline.hexpire(hKey, this.DvLatestMetricCacheTimeout, 'FIELDS', metricNames.length, ...metricNames);
    await redisPipeline.exec();
  }

  async saveMultiEntity(data: DeviceLatestMetric[]): Promise<void> {
    if (!data.length) return;
    const deviceId = data[0].deviceId;
    const hKey = `dvltmetric-cache-${deviceId}`;
    const obj: Record<string, string> = {};
    const redisPipeline = this.redisService.redisClient.pipeline();
    const metricNames: string[] = [];
    data.forEach((item) => {
      obj[item.metricName] = JSON.stringify({
        timestamp: item.timestamp.getTime(),
        value: processTelemetryRawData(item),
      });
      metricNames.push(item.metricName);
    });
    redisPipeline.hset(hKey, obj);
    redisPipeline.hexpire(hKey, this.DvLatestMetricCacheTimeout, 'FIELDS', metricNames.length, ...metricNames);
    await redisPipeline.exec();
  }

  async getMulti(deviceId: string, metricNames: string[]): Promise<{ data: TelemetryLatestData; rest: string[] }> {
    const cachedData: TelemetryLatestData = {};
    const hKey = `dvltmetric-cache-${deviceId}`;
    const redisRes = await this.redisService.redisClient.hgetall(hKey);
    const restKeys = metricNames.reduce(
      (acc, item) => {
        acc[item] = true;
        return acc;
      },
      {} as Record<string, boolean>,
    );
    Object.entries(redisRes).forEach(([metricName, val]) => {
      cachedData[metricName] = validateInstance(TelemetryHistorySingleDto, JSON.parse(val));
    });
    const finalData: TelemetryLatestData = {};
    if (!metricNames.length) return { data: cachedData, rest: [] };
    metricNames.forEach((name) => {
      if (name in redisRes) {
        delete restKeys[name];
        finalData[name] = cachedData[name];
      }
    });
    return { data: finalData, rest: Object.keys(restKeys) };
  }

  async deleteMulti(deviceId: string, keys: string[]): Promise<void> {
    if (!keys.length) return;
    const hKey = `dvltmetric-cache-${deviceId}`;
    await this.redisService.redisClient.hdel(hKey, ...keys);
  }
}
