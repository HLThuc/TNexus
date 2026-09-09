import { RedisService } from '@/redis/redis.service';
import { TelemetryScopeEnum } from '@/shared/data/common.enum';
import { processTelemetryRawData } from '@/shared/utils/process-telemetry-data.util';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TelemetryCacheData } from './constants/telemetry.data';
import type {
  TelemetryHistoryData,
  TelemetryHistorySingleData,
} from './dto/telemetry.dto';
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
    this.TelemetryCacheTimeout = this.configService.get<number>(
      'TELMETRY_CACHE_TIMEOUT',
      300_000,
    );
  }

  /**
   * @description save latest telemetry as cache in redis
   * @param deviceId telemetry device id
   * @param metricName telemetry data key
   * @param value telemetry data
   */
  async saveMulti(deviceId: string, data: TelemetryCacheData): Promise<void> {
    const cacheData: TelemetryCacheData = {};
    for (const [key, val] of Object.entries(data)) {
      const redisKey = `cached-${deviceId}-${TelemetryScopeEnum.TELEMETRY}-${key}`;
      cacheData[redisKey] = val;
    }
    await this.redisService.msetObj(cacheData, this.TelemetryCacheTimeout);
  }

  async saveMultiEntity(data: DeviceLatestMetric[]): Promise<void> {
    const cacheData: TelemetryCacheData = {};
    for (const item of data) {
      const itemData: TelemetryHistorySingleData = {
        timestamp: item.timestamp,
        value: processTelemetryRawData(item),
      };
      const key = `cached-${item.deviceId}-${TelemetryScopeEnum.TELEMETRY}-${item.metricName}`;
      cacheData[key] = itemData;
    }
    await this.redisService.msetObj(cacheData, this.TelemetryCacheTimeout);
  }

  async getMulti(
    deviceId: string,
    keys: string[],
  ): Promise<{ data: TelemetryHistoryData; restKeys: string[] }> {
    const data: TelemetryHistoryData = {};
    for (const key of keys) {
      const val = await this.get(deviceId, key);
      if (val) {
        data[key] = [val];
      }
    }
    const restKeys = keys.filter((key) => data[key]);
    return { data, restKeys };
  }

  /**
   * @description get latest telmetry
   * @param deviceId telemetry device id
   * @param metricName telemetry data key
   * @returns latest telmetry, if not found, return null
   */
  async get(
    deviceId: string,
    metricName: string,
  ): Promise<TelemetryHistorySingleData | null> {
    const key = `cached-${deviceId}-${TelemetryScopeEnum.TELEMETRY}-${metricName}`;
    const data = await this.redisService.get(key);
    if (data === null || data === undefined) return null;
    return JSON.parse(data) as TelemetryHistorySingleData;
  }
}
