import { TelemetryQueueData } from '@/telemetries/telemetry.data';
import { HttpException, HttpStatus, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private client!: Redis;
  private readonly TELEMETRY_REDIS_KEY = 'telemetry:queue';

  constructor(
    private configService: ConfigService
  ) {}

  onModuleInit() {
    this.client = new Redis({
      host: this.configService.get<string>('REDIS_HOST'),
      port: this.configService.get<number>('REDIS_PORT'),
      password: this.configService.get<string>('REDIS_PASSWORD'),
    });
  }

  onModuleDestroy() {
    this.client.quit();
  }

  async setWithExpiry(key: string, value: string, seconds: number): Promise<void> {
    await this.client.set(key, value, 'EX', seconds);
  }

  async get(key: string): Promise<string | null> {
    return await this.client.get(key);
  }

  async del(key: string): Promise<number> {
    return await this.client.del(key);
  }

  async pushTelemetry(data: Record<string, any>, deviceId: string): Promise<boolean> {
    if (typeof data !== 'object') {
      throw new HttpException('data input must be object type', HttpStatus.FORBIDDEN);
    }
    const newData: TelemetryQueueData = {
      timestamp: new Date(),
      deviceId: deviceId,
      data: data,
    }
    const num = await this.client.rpush(this.TELEMETRY_REDIS_KEY, JSON.stringify(newData));
    return num > 0;
  }

  async popTelemetryBatch(size: number = 500): Promise<string[]> {
    const pipeline = this.client.pipeline();
    pipeline.lrange(this.TELEMETRY_REDIS_KEY, 0, size - 1);
    pipeline.ltrim(this.TELEMETRY_REDIS_KEY, size, -1);
    const res = await pipeline.exec();
    if (!res) return [];
    const rawData = res[0][1] as string[];
    return rawData;
  }

}