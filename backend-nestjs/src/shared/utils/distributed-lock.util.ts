import { RedisSubscription } from '@/redis/constants/redis.data';
import { RedisService } from '@/redis/redis.service';
import { BadRequestException } from '@nestjs/common';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { randomUUID } from 'crypto';
import { validateInstance } from './common.util';

export class SingleFliKeys {
  static cacheDevcieByToken(token: string): string {
    return `sf:dvtk:${token}`;
  }
  static cacheDevcieById(deviceId: string): string {
    return `sf:dvid:${deviceId}`;
  }
  static isUserDeleted(userId: string): string {
    return `usr:del:${userId}`;
  }
  static validateAndGetUser(userId: string): string {
    return `usr:valget:${userId}`;
  }
}

class MsgDto<T> {
  @IsNotEmpty()
  @IsString()
  status!: 'ok' | 'err';

  @IsOptional()
  data?: T;

  @IsOptional()
  @IsString()
  error?: string;
}

type MsgType<T> = InstanceType<typeof MsgDto<T>>;

type EvalResult = [string | null, string | null];

const lockMap: Map<string, Promise<MsgType<unknown>>> = new Map<string, Promise<MsgType<unknown>>>();

function validateMsg<T>(data: unknown): MsgType<T> {
  return validateInstance(MsgDto<T>, data);
}

function isStringOrNull(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isEvalResult(data: unknown): data is EvalResult {
  return Array.isArray(data) && data.length === 2 && isStringOrNull(data[0]) && isStringOrNull(data[1]);
}

function processEvalResult(data: unknown): EvalResult {
  if (!isEvalResult(data)) {
    return [null, null];
  }
  return data;
}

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
    return validateMsg<T>(await lock);
  }
  const result = processEvalResult(await redisService.redisClient.acquireLockAndGetVal(lockKey, lockValue));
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
    return validateMsg(await lock2);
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
    let sub: RedisSubscription | undefined = undefined;
    // Exp = 10
    sub = await redisService.subscribe(channel, async (chn: string, message: string) => {
      if (chn === channel) {
        const msgStr = await redisService.get(message);
        let msg: MsgType<T> = {
          status: 'err',
          error: 'get data failed',
        };
        try {
          if (msgStr) {
            msg = validateMsg<T>(JSON.parse(msgStr));
          }
        } finally {
          await cleanup(msg);
        }
      }
    });
    const data = await redisService.get(dataKey);
    if (data) {
      try {
        const parsedData = validateMsg<T>(JSON.parse(data));
        await cleanup(parsedData);
        return parsedData;
      } catch (err) {
        await cleanup(null, true, String(err));
      }
    }
    async function cleanup(data: MsgType<T> | null, hasError: boolean = false, errMsg?: string) {
      if (done) return;
      done = true;
      if (hasError || data === null) {
        rj(new BadRequestException(errMsg || 'wait for data timeout'));
      } else {
        rs(data);
      }
      clearTimeout(timeoutTimer);
      if (lockMap.get(lockKey) === newPromise) lockMap.delete(lockKey);
      await sub?.unsubscribe();
    }
    return await newPromise;
  }
  return {
    status: 'err',
    error: 'get dataKey failed, should retry again',
  };
}
