import { getRedisConfig } from '@/shared/configs/redis.config';
import { Injectable, InternalServerErrorException, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis, { ChainableCommander } from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private logger = new Logger(RedisService.name);
  private client!: Redis;

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit() {
    this.client = new Redis(getRedisConfig(this.configService));
    try {
      // FLUSHDB: delete all key of current database
      // FLUSHALL: delete all key in all database of Redis server
      await this.client.flushall();
      this.logger.log('flushed Redis successfully');
    } catch (error) {
      this.logger.error('flush Redis ERROR:', error);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.quit();
  }

  transfromData(data: unknown): string | number {
    if (typeof data === 'string' || typeof data === 'number') return data;
    if (typeof data === 'object' && data !== null) return JSON.stringify(data);
    throw new InternalServerErrorException(`invalid input data type: ${typeof data}`);
  }

  async set(key: string, value: unknown, seconds?: number): Promise<void> {
    const payload = this.transfromData(value);
    if (seconds) {
      await this.client.set(key, payload, 'EX', seconds);
    }
    await this.client.set(key, payload);
  }

  async msetObj(data: Record<string, unknown>, seconds?: number): Promise<void> {
    const pipeline = this.client.pipeline();
    if (seconds) {
      for (const [key, val] of Object.entries(data)) {
        const processedVal = this.transfromData(val);
        pipeline.set(key, processedVal, 'EX', seconds);
      }
    } else {
      for (const [key, val] of Object.entries(data)) {
        const processedVal = this.transfromData(val);
        pipeline.set(key, processedVal);
      }
    }
    await pipeline.exec();
  }

  async hasKey(key: string): Promise<boolean> {
    const result = await this.client.exists(key);
    return result === 1;
  }

  async get(key: string): Promise<string | null> {
    return await this.client.get(key);
  }

  async del(key: string): Promise<number> {
    return await this.client.del(key);
  }

  /**
   * Adds an element to the end of a Redis list.
   *
   * @param key - The name of the Redis list
   * @param data - The value to be added; if not a string, it will be serialized as JSON
   * @returns A promise that resolves to the length of the list after the push operation
   */
  async rpush(key: string, data: unknown): Promise<number> {
    const payload = this.transfromData(data);
    return await this.client.rpush(key, payload);
  }

  getPipeline(): ChainableCommander<'resp2'> {
    return this.client.pipeline();
  }

  async getLen(key: string): Promise<number> {
    return this.client.llen(key);
  }

  /**
   * Retrieves a range of elements from a Redis list and optionally trims the list.
   *
   * @param key - The name of the Redis list
   * @param size - The number of elements to retrieve (default: 500)
   * @param pop - If true, removes the retrieved elements from the list (default: true)
   * @returns A promise that resolves to an array of string values representing the list elements
   */
  async lget(key: string, size: number = 500, pop: boolean = true): Promise<string[]> {
    const pipeline = this.client.pipeline();
    pipeline.lrange(key, 0, size - 1);
    if (pop) {
      pipeline.ltrim(key, size, -1);
    }
    const res = await pipeline.exec();
    if (!res) return [];
    const rawData = res[0][1] as string[];
    return rawData;
  }
}
