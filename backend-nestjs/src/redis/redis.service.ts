import { getRedisConfig, getRedisTelemetryConfig } from '@/shared/configs/redis.config';
import { ExceptionMessages } from '@/shared/data/common.constant';
import {
  BadGatewayException,
  Injectable,
  InternalServerErrorException,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import Redis from 'ioredis';
import { RedisPubSubOnMsgCb, RedisSubscription, RedisType } from './constants/redis.data';

/**
 * Service for handling Redis operations including pub/sub, hash operations and basic key-value operations
 */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  /**
   * Lua script to get all fields of a hash with TTL expiration
   */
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

  private readonly luaAcquireLockAndGetVal = `
    local lockKey = KEYS[1]
    local initLockVal = KEYS[2]
    local acquired = redis.call("set", lockKey, initLockVal, "PX", 6000, "NX")
    local locKVal = redis.call("get", lockKey)
    return { acquired, locKVal }
  `;

  private readonly luaSetNewDateTime = `
    local current = redis.call('GET', KEYS[1])
    local incoming = ARGV[1]

    if not current or incoming > current then
        redis.call('SET', KEYS[1], incoming, 'EX', ARGV[2])
        return 1
    end

    return 0
  `;

  private logger = new Logger(RedisService.name);
  private client!: Redis;
  private pubSubClient!: Redis;
  private telemetryClient!: Redis;
  private unsubscribeSet: Set<string> = new Set<string>();

  /**
   * Map to store Pub/Sub message handlers by channel and client ID
   */
  private mapPubSubOnMsg: Map<string, Set<RedisPubSubOnMsgCb>> = new Map<string, Set<RedisPubSubOnMsgCb>>();

  /**
   * Set of callbacks to be called when Redis client is ready
   */
  private mapOnRedisReady: Map<RedisType, Set<() => Promise<void>>> = new Map<RedisType, Set<() => Promise<void>>>();

  private isClientReady: Record<RedisType, boolean> = { common: false, telemetry: false };

  /**
   * Initialize Redis clients on module initialization
   */
  onModuleInit() {
    // common client
    this.client = new Redis(getRedisConfig());
    this.client.on('ready', () => {
      this.onClientReady('common').catch((err) =>
        this.logger.error(`error when handling common redis client on ready event: ${err}`),
      );
    });
    this.client.on('close', () => {
      this.isClientReady.common = false;
    });

    // pubsub client
    this.pubSubClient = new Redis(getRedisConfig());
    this.pubSubClient.on('message', (c, m) => {
      this.onMessage(c, m).catch((reason) => this.logger.error(`redis on message error: ${reason}`));
    });
    this.pubSubClient.on('ready', () => {
      this.onPubsubClientReady().catch((err) =>
        this.logger.error(`error when handling on pubsub ready callback: ${err}`),
      );
    });
    this.pubSubClient.on('error', (err) => this.logger.error(`redis pubsub error: ${err}`));

    // telemetry client
    this.telemetryClient = new Redis(getRedisTelemetryConfig());
    this.telemetryClient.on('ready', () => {
      this.onClientReady('telemetry').catch((err) =>
        this.logger.error(`error when handling telemetry redis client telemetry on ready event: ${err}`),
      );
    });
    this.telemetryClient.on('close', () => {
      this.isClientReady.telemetry = false;
    });

    // define command
    this.client.defineCommand('hgetallexp', { lua: this.luaHgetAllExp, numberOfKeys: 1 });
    this.client.defineCommand('acquireLockAndGetVal', { lua: this.luaAcquireLockAndGetVal, numberOfKeys: 2 });
    this.client.defineCommand('setNewerDatetime', { lua: this.luaSetNewDateTime, numberOfKeys: 1 });
  }

  private async onClientReady(type: RedisType) {
    this.isClientReady[type] = true;
    for (const type of this.mapOnRedisReady.values()) {
      for (const cb of type) {
        try {
          await cb();
        } catch (err) {
          this.logger.error(`An error occurred in a callback function during the Redis 'on ready' event.: ${err}`);
        }
      }
    }
  }

  /**
   * Clean up Redis connections when module is destroyed
   */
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
    try {
      await this.telemetryClient.quit();
    } catch (err) {
      this.logger.error(err);
    }
  }

  private async onPubsubClientReady() {
    for (const channel of this.unsubscribeSet.values()) {
      try {
        await this.pubSubClient.unsubscribe(channel);
        this.unsubscribeSet.delete(channel);
      } catch (err) {
        this.logger.error(`failed to unsub from channel ${channel} with error: ${err}`);
      }
    }
  }

  /**
   * Transform data to string or number for Redis storage
   */
  transfromData(data: unknown): string | number {
    if (typeof data === 'string' || typeof data === 'number') return data;
    if ((typeof data === 'object' && data !== null) || Array.isArray(data)) return JSON.stringify(data);
    throw new InternalServerErrorException(ExceptionMessages.INVALID_INPUT_DATA_TYPE.replace('{type}', typeof data));
  }

  /**
   * Get Redis client instance
   */
  get redisClient(): Redis {
    return this.client;
  }

  get redisTlClient(): Redis {
    return this.telemetryClient;
  }

  /**
   * Handle incoming Pub/Sub messages
   */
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

  /**
   * Subscribe to a Redis channel with a message handler
   */
  async subscribe(channel: string, onMsgCb: RedisPubSubOnMsgCb): Promise<RedisSubscription> {
    if (!this.mapPubSubOnMsg.get(channel)) {
      this.mapPubSubOnMsg.set(channel, new Set<RedisPubSubOnMsgCb>());
      try {
        await this.pubSubClient.subscribe(channel);
      } catch (err) {
        this.mapPubSubOnMsg.delete(channel);
        throw new BadGatewayException(
          ExceptionMessages.SUBSCRIBE_FAILED.replace('{channel}', channel).replace('{err}', String(err)),
        );
      }
    }
    this.mapPubSubOnMsg.get(channel)?.add(onMsgCb);
    this.unsubscribeSet.delete(channel);
    return {
      channel,
      unsubscribe: async () => {
        await this.unsubscribe(channel, onMsgCb);
      },
    };
  }

  /**
   * Unsubscribe from a Redis channel
   */
  async unsubscribe(channel: string, onMsgCb: RedisPubSubOnMsgCb): Promise<void> {
    const clients = this.mapPubSubOnMsg.get(channel);
    if (!clients || !clients.has(onMsgCb)) return;
    clients.delete(onMsgCb);
    if (clients.size === 0) {
      this.mapPubSubOnMsg.delete(channel);
      try {
        await this.pubSubClient.unsubscribe(channel);
      } catch (err) {
        this.unsubscribeSet.add(channel);
        this.logger.error(`unsubscribe ${channel} failed: ${err}`);
      }
    }
  }

  /**
   * Subscribe to Redis ready event
   */
  async subscribeOnReadyEvent(type: RedisType, callback: () => Promise<void>) {
    if (!this.mapOnRedisReady.has(type)) this.mapOnRedisReady.set(type, new Set<() => Promise<void>>());
    this.mapOnRedisReady.get(type)!.add(callback);
    if (this.isClientReady[type]) await callback();
  }

  /**
   * Unsubscribe from Redis ready event
   */
  unsubscribeOnReadyEvent(type: RedisType, callback: () => Promise<void>) {
    this.mapOnRedisReady.get(type)?.delete(callback);
  }

  /**
   * Publish a message to a Redis channel
   */
  async publish(channel: string, message: string): Promise<void> {
    try {
      await this.pubSubClient.publish(channel, message);
    } catch (err) {
      this.logger.error(`unable to publish redis channel ${channel} with message ${message}: ${err}`);
    }
  }

  /**
   * Set hash field with expiration time
   */
  async hsetex(hkey: string, fieldKey: string, value: string | number, seconds: number): Promise<void> {
    const res = await this.client.hsetex(hkey, 'EX', seconds, 'FIELDS', 1, fieldKey, value);
    if (!res) {
      throw new InternalServerErrorException(ExceptionMessages.REDIS_HSETEX_ERROR);
    }
  }

  /**
   * Get hash field with expiration time
   */
  async hgetex(hkey: string, fieldKey: string, seconds: number): Promise<string | null> {
    const res = await this.client.hgetex(hkey, 'EX', seconds, 'FIELDS', 1, fieldKey);
    if (!res.length) return null;
    return res[0];
  }

  /**
   * Get and delete hash field
   */
  async hgetdel(hkey: string, fieldKey: string): Promise<string | null> {
    const res = await this.client.hgetdel(hkey, 'FIELDS', 1, fieldKey);
    if (!res.length) return null;
    return res[0];
  }

  async hsetIfExist(hkey: string, fieldKey: string, value: string | number): Promise<number> {
    return await this.client.hsetex(hkey, 'FXX', 'FIELDS', 1, fieldKey, value);
  }

  /**
   * Get all fields of a hash with expiration time
   */
  async hgetallEx(key: string, seconds: number): Promise<Record<string, string>> {
    const result = await this.client.hgetallexp(key, seconds);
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

  /**
   * Set a key with optional expiration time
   */
  async set(key: string, value: unknown, seconds?: number): Promise<void> {
    const payload = this.transfromData(value);
    if (seconds) {
      await this.client.set(key, payload, 'EX', seconds);
    } else {
      await this.client.set(key, payload);
    }
  }

  /**
   * Get a key value
   */
  async get(key: string): Promise<string | null> {
    try {
      return await this.client.get(key);
    } catch (err) {
      this.logger.error(`unable to call redis get: ${err}`);
      return null;
    }
  }

  /**
   * Delete a key
   */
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
}
