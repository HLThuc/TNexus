import { getRedisConfig } from '@/shared/configs/redis.config';
import { ExceptionMessages } from '@/shared/data/common.constant';
import {
  BadGatewayException,
  Injectable,
  InternalServerErrorException,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import Redis from 'ioredis';
import { RedisPubSubOnMsgCb } from './constants/redis.data';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly luaHgetAllExp = `
    local hashKey = KEYS[1]
    local data = redis.call('HGETALL', hashKey)
    if #data == 0 then
      return nil
    end
    local ttlSeconds = tonumber(ARGV[1])
    if ttlSeconds and ttlSeconds > 0 then
      redis.call('EXPIRE', hashKey, ttlSeconds)
    end
    return data
  `;
  private readonly luaHgetExp = `
    local hashKey = KEYS[1]
    local fieldKey = KEYS[2]
    local ttlSeconds = tonumber(ARGV[1])
    local data = redis.call('HGET', hashKey, fieldKey)
    if not data then
      return nil
    end
    if ttlSeconds and ttlSeconds > 0 then
      redis.call('HEXPIRE', hashKey, ttlSeconds, 'FIELDS', 1, fieldKey)
    end
    return data
  `;
  private readonly luaHgetDel = `
    local hashKey = KEYS[1]
    local fieldKey = KEYS[2]
    local data = redis.call('HGET', hashKey, fieldKey)
    if not data then
      return nil
    end
    redis.call('HDEL', hashKey, fieldKey)
    return data
  `;
  private logger = new Logger(RedisService.name);
  private client!: Redis;
  private pubSubClient!: Redis;
  private mapPubSubOnMsg: Map<string, Map<string, RedisPubSubOnMsgCb>> = new Map<
    string,
    Map<string, RedisPubSubOnMsgCb>
  >();
  private mapOnRedisReady: Set<() => Promise<void>> = new Set<() => Promise<void>>();
  private isClientReady: boolean = false;

  constructor(private readonly configService: ConfigService) {}

  onModuleInit() {
    this.client = new Redis(getRedisConfig());
    this.client.on('ready', async () => {
      this.isClientReady = true;
      try {
        for (const cb of this.mapOnRedisReady) {
          await cb();
        }
      } catch (err) {
        this.logger.error(`error when handling redis client on ready event: ${err}`);
      }
    });
    this.client.on('close', () => {
      this.isClientReady = true;
    });
    this.pubSubClient = new Redis(getRedisConfig());
    this.pubSubClient.on('message', (c, m) => {
      this.onMessage(c, m).catch((reason) => this.logger.error(`redis on message error: ${reason}`));
    });
    this.pubSubClient.on('error', (err) => this.logger.error(`redis pubsub error: ${err}`));
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.client.quit();
    } catch (err) {
      this.logger.error(err);
    }
    try {
      await this.pubSubClient.quit();
    } catch (err) {
      this.logger.error(err);
    }
  }

  transfromData(data: unknown): string | number {
    if (typeof data === 'string' || typeof data === 'number') return data;
    if (typeof data === 'object' && data !== null) return JSON.stringify(data);
    throw new InternalServerErrorException(ExceptionMessages.INVALID_INPUT_DATA_TYPE.replace('{type}', typeof data));
  }

  get redisClient(): Redis {
    return this.client;
  }

  private async onMessage(channel: string, message: string): Promise<void> {
    const clients = this.mapPubSubOnMsg.get(channel);
    if (!clients) {
      await this.pubSubClient.unsubscribe(channel);
      return;
    }
    for (const client of clients.values()) {
      try {
        await client(channel, message);
      } catch (err) {
        this.logger.error(`error in callback function (on redis message): ${err}`);
      }
    }
  }

  async subscribe(channel: string, onMsgCb: RedisPubSubOnMsgCb): Promise<string> {
    const clientId = randomUUID();
    if (!this.mapPubSubOnMsg.get(channel)) {
      this.mapPubSubOnMsg.set(channel, new Map<string, RedisPubSubOnMsgCb>());
      try {
        await this.pubSubClient.subscribe(channel);
      } catch (err) {
        this.mapPubSubOnMsg.delete(channel);
        throw new BadGatewayException(
          ExceptionMessages.SUBSCRIBE_FAILED.replace('{channel}', channel).replace('{err}', String(err)),
        );
      }
    }
    this.mapPubSubOnMsg.get(channel)?.set(clientId, onMsgCb);
    return clientId;
  }

  async unsubscribe(channel: string, clientId: string): Promise<void> {
    const clients = this.mapPubSubOnMsg.get(channel);
    if (!clients || !clients.get(clientId)) return;
    clients.delete(clientId);
    if (clients.size === 0) {
      this.mapPubSubOnMsg.delete(channel);
      try {
        await this.pubSubClient.unsubscribe(channel);
      } catch (err) {
        this.logger.error(`unsubscribe ${channel} failed: ${err}`);
      }
    }
  }

  subscribeOnReadyEvent(callback: () => Promise<void>) {
    this.mapOnRedisReady.add(callback);
    if (this.isClientReady) callback();
  }

  unsubscribeOnReadyEvent(callback: () => Promise<void>) {
    this.mapOnRedisReady.delete(callback);
  }

  async publish(channel: string, message: string): Promise<void> {
    await this.pubSubClient.publish(channel, message);
  }

  async hsetex(hkey: string, fieldKey: string, value: string | number, seconds: number): Promise<void> {
    const result = await this.client
      .pipeline()
      .hset(hkey, { [fieldKey]: value })
      .hexpire(hkey, seconds, 'FIELDS', 1, fieldKey)
      .exec();
    if (!result || result.length !== 2 || result[0][0] !== null || result[1][0] !== null) {
      throw new InternalServerErrorException(ExceptionMessages.REDIS_HSETEX_ERROR);
    }
  }

  async hgetex(hkey: string, fieldKey: string, seconds: number): Promise<string | number | null> {
    const result = await this.client.eval(this.luaHgetExp, 2, hkey, fieldKey, seconds);
    if (typeof result === 'string' || typeof result === 'number') return result;
    return null;
  }

  async hgetdel(hkey: string, fieldKey: string): Promise<string | number | null> {
    const result = await this.client.eval(this.luaHgetDel, 2, hkey, fieldKey);
    if (typeof result === 'string' || typeof result === 'number' || result === null) return result;
    return null;
  }

  async hgetallEx(key: string, seconds: number): Promise<Record<string, string>> {
    const result = await this.client.eval(this.luaHgetAllExp, 1, key, seconds);
    if (!result || !Array.isArray(result) || !result.length) return {};
    const records: Record<string, string> = {};
    for (let i = 0; i < result.length - 1; i += 2) {
      const key: unknown = result[i];
      const val: unknown = result[i + 1];
      if (typeof key !== 'string' || typeof val !== 'string') {
        this.logger.error('hgetallEx Error, type of key or value must be string');
        continue;
      }
      records[key] = val;
    }
    return records;
  }

  async set(key: string, value: unknown, seconds?: number): Promise<void> {
    const payload = this.transfromData(value);
    if (seconds) {
      await this.client.set(key, payload, 'EX', seconds);
    } else {
      await this.client.set(key, payload);
    }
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
