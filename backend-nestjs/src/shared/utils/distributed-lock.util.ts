import { RedisService } from '@/redis/redis.service';
import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { setTimeout } from 'timers';

type lockMapValue = { resolve: (value: unknown) => unknown; tm: NodeJS.Timeout; promise: Promise<unknown> };

const lockMap: Map<string, lockMapValue> = new Map<string, lockMapValue>();

export async function singleFlightLock(
  redisService: RedisService,
  lockKey: string,
  callback: () => unknown,
): Promise<void> {
  const lockValue = randomUUID();
  const chanel = `chanel:${lockKey}`;
  const msg = 'ready';
  lockKey = `lock:${lockKey}`;
  const lock = lockMap.get(lockKey);
  if (lock) {
    await lock.promise;
    return;
  }
  const acquired = await redisService.redisClient.set(lockKey, lockValue, 'PX', 5000, 'NX');
  if (acquired) {
    try {
      await callback();
      await redisService.publish(chanel, msg);
    } finally {
      const luaScript = `
        if redis.call("get", KEYS[1]) == ARGV[1] then
          return redis.call("del", KEYS[1])
        else
          return 0
        end
      `;
      await redisService.redisClient.eval(luaScript, 1, lockKey, lockValue);
    }
  } else {
    let rs!: (value: unknown) => unknown;
    let rj!: (reason?: any) => void;
    let timeoutTimer!: NodeJS.Timeout;
    const newPromise = new Promise((resolve, reject) => {
      rs = resolve;
      rj = reject;
      timeoutTimer = setTimeout(() => {
        cleanup(true).catch(() => console.error('error when clean up the lock'));
      }, 5000);
    });
    lockMap.set(lockKey, {
      promise: newPromise,
      resolve: rs,
      tm: timeoutTimer,
    });
    const clientId = await redisService.subsrribe(chanel, async (chn: string, message: string) => {
      if (chn === chanel && message === msg) {
        await cleanup();
      }
    });
    async function cleanup(timeout: boolean = false) {
      if (timeout) {
        rj(new BadRequestException('wait for data timeout'));
      } else {
        rs('OK');
      }
      clearTimeout(timeoutTimer);
      lockMap.delete(lockKey);
      await redisService.unsubscribe(chanel, clientId);
    }
    const currentLock = lockMap.get(lockKey);
    if (currentLock) await currentLock.promise;
  }
}
