import { RedisService } from '@/redis/redis.service';
import { TelemetryScopeEnum } from '@/shared/data/common.enum';
import { Injectable } from '@nestjs/common';

@Injectable()
export class TelemetryCacheService {
  constructor(private readonly redisService: RedisService) {}

  async saveTelemetry(
    deviceId: string,
    metricName: string,
    value: any,
  ): Promise<void> {
    const key = `cached-${deviceId}-${TelemetryScopeEnum.TELEMETRY}-${metricName}`;
    await this.redisService.set(key, value);
  }
}
