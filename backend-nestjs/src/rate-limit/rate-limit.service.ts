import { RedisService } from '@/redis/redis.service';
import { Injectable } from '@nestjs/common';

@Injectable()
export class RateLimitService {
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
  constructor(private readonly redisService: RedisService) {}

  async isAllowed(key: string, limit: number, windowSec: number): Promise<boolean> {
    const now = Date.now();
    const windowsMs = windowSec * 1000;
    const currentWindow = Math.floor(now / windowsMs);
    const lastWindow = currentWindow - 1;
    const currentKey = `rlm:${key}:${currentWindow}`;
    const lastKey = `rlm:${key}:${lastWindow}`;
    const res = await this.redisService.redisClient.eval(
      this.luaCheckLimit,
      2,
      currentKey,
      lastKey,
      limit,
      windowsMs,
      windowSec,
      now,
      1,
    );
    return res === 1;
  }

  async raiseValue(key: string, limit: number, windowSec: number, value: number): Promise<void> {
    const now = Date.now();
    const windowsMs = windowSec * 1000;
    const currentWindow = Math.floor(now / windowsMs);
    const lastWindow = currentWindow - 1;
    const currentKey = `rlm:${key}:${currentWindow}`;
    const lastKey = `rlm:${key}:${lastWindow}`;
    await this.redisService.redisClient.eval(
      this.luaCheckLimit,
      2,
      currentKey,
      lastKey,
      limit,
      windowsMs,
      windowSec,
      now,
      value,
    );
  }
}
