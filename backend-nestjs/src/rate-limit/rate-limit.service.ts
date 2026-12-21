import { RedisService } from '@/redis/redis.service';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class RateLimitService implements OnApplicationBootstrap {
  private isEnable = true;
  /**
   * Lua script for rate limiting with sliding window counter algorithm.
   * This implements a token bucket algorithm that tracks current and previous windows,
   * calculates estimated usage, and allows incrementing values while maintaining limits.
   */
  private readonly luaCheckLimit = `
    local currKey = KEYS[1]
    local prevKey = KEYS[2]
    local limit = tonumber(ARGV[1])
    local windowMs = tonumber(ARGV[2])
    local windowSec = tonumber(ARGV[3])
    local now = tonumber(ARGV[4])
    local raiseValue = tonumber(ARGV[5])

    local curr = tonumber(redis.call('GET', currKey) or 0)
    local prev = tonumber(redis.call('GET', prevKey) or 0)

    local elapsedRatio = (now % windowMs) / windowMs
    local estimated = prev * (1 - elapsedRatio) + curr

    if estimated >= limit then
      return 0
    end

    redis.call('INCRBY', currKey, raiseValue)
    redis.call('EXPIRE', currKey, windowSec * 3)
    return 1
  `;

  constructor(
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
  ) {}

  onApplicationBootstrap() {
    this.redisService.redisClient.defineCommand('checkRateLimit', { lua: this.luaCheckLimit, numberOfKeys: 2 });
    const isEnableStr = this.configService.get<string>('ENABLE_RATELIMIT', 'true');
    if (isEnableStr.toLowerCase() === 'false') this.isEnable = false;
  }

  /**
   * Checks if a request is allowed based on rate limiting rules.
   * Uses sliding window algorithm to track usage over time windows.
   *
   * @param key - Unique identifier for the rate limit (e.g., IP address or user ID)
   * @param limit - Maximum number of requests allowed in the window
   * @param windowSec - Time window in seconds during which requests are counted
   * @returns Promise<boolean> - True if request is allowed, false otherwise
   */
  async isAllowed(key: string, limit: number, windowSec: number): Promise<boolean> {
    if (!this.isEnable) return true;
    const now = Date.now();
    const windowsMs = windowSec * 1000;
    const currentWindow = Math.floor(now / windowsMs);
    const lastWindow = currentWindow - 1;
    const currentKey = RedisKey.rateLimit(key, currentWindow);
    const lastKey = RedisKey.rateLimit(key, lastWindow);

    // Execute Lua script to check rate limit
    const res = await this.redisService.redisClient.checkRateLimit(
      currentKey,
      lastKey,
      limit,
      windowsMs,
      windowSec,
      now,
      1, // Default raise value of 1 for isAllowed calls
    );

    return res === 1;
  }

  /**
   * Increases the counter for a specific key by a given value.
   * This should be called when a request is processed successfully to increment usage count.
   *
   * @param key - Unique identifier for the rate limit (e.g., IP address or user ID)
   * @param limit - Maximum number of requests allowed in the window
   * @param windowSec - Time window in seconds during which requests are counted
   * @param value - Amount to increment the counter by
   */
  async raiseValue(key: string, limit: number, windowSec: number, value: number): Promise<void> {
    if (!this.isEnable) return;
    const now = Date.now();
    const windowsMs = windowSec * 1000;
    const currentWindow = Math.floor(now / windowsMs);
    const lastWindow = currentWindow - 1;
    const currentKey = RedisKey.rateLimit(key, currentWindow);
    const lastKey = RedisKey.rateLimit(key, lastWindow);

    // Execute Lua script to increment the counter
    await this.redisService.redisClient.checkRateLimit(
      currentKey,
      lastKey,
      limit,
      windowsMs,
      windowSec,
      now,
      value, // Custom raise value for this call
    );
  }
}
