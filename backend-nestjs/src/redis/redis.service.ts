import { getRedisConfig } from '@/shared/configs/redis.config';
import { Injectable, InternalServerErrorException, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import Redis from 'ioredis';
import { RedisPubSubOnMsgCb } from './constants/redis.data';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private logger = new Logger(RedisService.name);
  private client!: Redis;
  private pubSubClient!: Redis;
  private mapPubSubOnMsg: Map<string, Map<string, RedisPubSubOnMsgCb>> = new Map<
    string,
    Map<string, RedisPubSubOnMsgCb>
  >();

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit() {
    this.client = new Redis(getRedisConfig());
    this.pubSubClient = new Redis(getRedisConfig());
    this.pubSubClient.on('message', (c, m) => {
      this.onMessage(c, m).catch((reason) => this.logger.error(`redis on message error: ${reason}`));
    });
    this.pubSubClient.on('error', (err) => this.logger.error(`redis pubsub error: ${err}`));
    if (this.configService.get<string>('ENVIRONMENT') !== 'development') return;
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
    await this.pubSubClient.quit();
  }

  transfromData(data: unknown): string | number {
    if (typeof data === 'string' || typeof data === 'number') return data;
    if (typeof data === 'object' && data !== null) return JSON.stringify(data);
    throw new InternalServerErrorException(`invalid input data type: ${typeof data}`);
  }

  get redisClient(): Redis {
    return this.client;
  }

  private async onMessage(chanel: string, message: string): Promise<void> {
    const clients = this.mapPubSubOnMsg.get(chanel);
    if (!clients) {
      await this.pubSubClient.unsubscribe(chanel);
      return;
    }
    for (const client of clients.values()) {
      await client(chanel, message);
    }
  }

  async subsrribe(chanel: string, onMsgCb: RedisPubSubOnMsgCb): Promise<string> {
    const clientId = randomUUID();
    if (!this.mapPubSubOnMsg.get(chanel)) {
      this.mapPubSubOnMsg.set(chanel, new Map<string, RedisPubSubOnMsgCb>());
      await this.pubSubClient.subscribe(chanel);
    }
    this.mapPubSubOnMsg.get(chanel)?.set(clientId, onMsgCb);
    return clientId;
  }

  async unsubscribe(chanel: string, clientId: string): Promise<void> {
    const clients = this.mapPubSubOnMsg.get(chanel);
    if (!clients || !clients.get(clientId)) return;
    clients.delete(clientId);
    if (clients.size === 0) {
      this.mapPubSubOnMsg.delete(chanel);
      await this.pubSubClient.unsubscribe(chanel);
    }
  }

  async publish(chanel: string, message: string): Promise<void> {
    await this.pubSubClient.publish(chanel, message);
  }

  async set(key: string, value: unknown, seconds?: number): Promise<void> {
    const payload = this.transfromData(value);
    if (seconds) {
      await this.client.set(key, payload, 'EX', seconds);
    } else {
      await this.client.set(key, payload);
    }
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
