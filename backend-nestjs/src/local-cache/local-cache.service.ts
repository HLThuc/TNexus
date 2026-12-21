import { RedisSubscription } from '@/redis/constants/redis.data';
import { RedisService } from '@/redis/redis.service';
import { RedisChannel } from '@/shared/utils/redis-key.util';
import { Cache, CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';

@Injectable()
export class CacheService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly maxSize = 20_000;
  private readonly keys = new Map<string, true>();
  private redisSubscription?: RedisSubscription;

  constructor(
    @Inject(CACHE_MANAGER)
    private readonly cache: Cache,
    private readonly redisService: RedisService,
  ) {}

  async onApplicationBootstrap() {
    this.redisSubscription = await this.redisService.subscribe(RedisChannel.CLEAR_LOCAL_CACHE, async (cn, _msg) => {
      if (cn === RedisChannel.CLEAR_LOCAL_CACHE) {
        await this.cache.clear();
        this.keys.clear();
      }
    });
  }

  async onApplicationShutdown() {
    await this.redisSubscription?.unsubscribe();
  }

  async set<T>(key: string, value: T, ttlMs: number): Promise<T> {
    if (!this.keys.has(key)) {
      if (this.keys.size >= this.maxSize) {
        const [oldestKey] = this.keys.keys();

        if (oldestKey !== undefined) {
          this.keys.delete(oldestKey);
          await this.cache.del(oldestKey);
        }
      }

      this.keys.set(key, true);
    }

    return this.cache.set<T>(key, value, ttlMs);
  }

  async get<T>(key: string): Promise<T | undefined> {
    return this.cache.get<T>(key);
  }

  async del(key: string): Promise<void> {
    this.keys.delete(key);
    await this.cache.del(key);
  }
}
