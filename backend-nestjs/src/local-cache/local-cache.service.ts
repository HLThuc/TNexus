import { Cache, CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';

@Injectable()
export class CacheService {
  private readonly maxSize = 20_000;
  private readonly keys = new Map<string, true>();

  constructor(
    @Inject(CACHE_MANAGER)
    private readonly cache: Cache,
  ) {}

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
