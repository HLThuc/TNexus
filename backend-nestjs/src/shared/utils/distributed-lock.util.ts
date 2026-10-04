import { RedisService } from '@/redis/redis.service';
import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { setTimeout } from 'timers';

type MsgType<T> = {
  status: 'ok' | 'err';
  data?: T;
  error?: string;
};

type EvalResult = [string | null, string | null];

const lockMap: Map<string, Promise<MsgType<unknown>>> = new Map<string, Promise<MsgType<unknown>>>();

export async function singleFlightLock<T>(
  redisService: RedisService,
  key: string,
  callback: () => Promise<T>,
): Promise<MsgType<T>> {
  const lockValue = randomUUID();
  const channel = `channel:${key}`;
  const lockKey = `lock:${key}`;
  const lock = lockMap.get(lockKey);
  if (lock) {
    return (await lock) as MsgType<T>;
  }
  const result = (await redisService.redisClient.eval(
    `
    local lockKey = KEYS[1]
    local initLockVal = KEYS[2]
    local acquired = redis.call("set", lockKey, initLockVal, "PX", 6000, "NX")
    local locKVal = redis.call("get", lockKey)
    return { acquired, locKVal }
  `,
    2,
    lockKey,
    lockValue,
  )) as EvalResult;
  if (!result || !result[1]) {
    return {
      status: 'err',
      error: 'get redis data failed, please retry again',
    };
  }
  const [acquired, dataKey] = result;
  // lock2 to prevent a lockMap has been set in the gap time
  const lock2 = lockMap.get(lockKey);
  if (lock2 && !acquired) {
    return (await lock2) as MsgType<T>;
  }
  if (acquired) {
    try {
      const result = await callback();
      const data: MsgType<T> = {
        status: 'ok',
        data: result,
      };
      await redisService.set(dataKey, JSON.stringify(data), 20);
      await redisService.publish(channel, dataKey);
      return data;
    } catch (err) {
      const data: MsgType<T> = {
        status: 'err',
        error: String(err),
      };
      await redisService.set(dataKey, JSON.stringify(data), 20);
      await redisService.publish(channel, dataKey);
      return data;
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
  } else if (dataKey) {
    let done = false;
    let rs!: (value: MsgType<T>) => unknown;
    let rj!: (reason?: any) => void;
    let timeoutTimer!: NodeJS.Timeout;
    const newPromise = new Promise<MsgType<T>>((resolve, reject) => {
      rs = resolve;
      rj = reject;
      timeoutTimer = setTimeout(() => {
        cleanup(null, true).catch((reason) => console.error(`error when clean up the lock: ${reason}`));
      }, 5000);
    });
    lockMap.set(lockKey, newPromise);
    // Exp = 10
    const clientId = await redisService.subscribe(channel, async (chn: string, message: string) => {
      if (chn === channel) {
        const msgStr = await redisService.get(message);
        let msg: MsgType<T> = {
          status: 'err',
          error: 'get data failed',
        };
        if (msgStr) {
          msg = JSON.parse(msgStr) as MsgType<T>;
        }
        await cleanup(msg);
      }
    });
    const data = await redisService.get(dataKey);
    if (data) {
      const parsedData = JSON.parse(data) as MsgType<T>;
      await cleanup(parsedData);
      return parsedData;
    }
    async function cleanup(data: MsgType<T> | null, timeout: boolean = false) {
      if (done) return;
      done = true;
      if (timeout || data === null) {
        rj(new BadRequestException('wait for data timeout'));
      } else {
        rs(data);
      }
      clearTimeout(timeoutTimer);
      if (lockMap.get(lockKey) === newPromise) lockMap.delete(lockKey);
      await redisService.unsubscribe(channel, clientId);
    }
    return await newPromise;
  }
  return {
    status: 'err',
    error: 'get dataKey failed, should retry again',
  };
}
