// src/shared/utils/distributed-lock.util.spec.ts
import { RedisService } from '@/redis/redis.service';
import { BadRequestException } from '@nestjs/common';
import { singleFlightLock } from './distributed-lock.util';

// ---------------------------------------------------------------
// Module-level mocks
// ---------------------------------------------------------------
const mockRandomUUID = jest.fn();

jest.mock('crypto', () => {
  const actual: Record<string, unknown> = jest.requireActual('crypto');
  return {
    ...actual,
    randomUUID: (...args: unknown[]): unknown => mockRandomUUID(...args),
  };
});

// ---------------------------------------------------------------
// Typed Redis service mock (only methods used by the util)
// ---------------------------------------------------------------
type SubHandle = {
  unsubscribe: jest.Mock<Promise<void>, []>;
};

type RedisServiceForLock = {
  redisClient: {
    eval: jest.Mock<Promise<unknown>, unknown[]>;
    acquireLockAndGetVal: jest.Mock<Promise<[string | null, string | null]>, [string, string]>;
  };
  set: jest.Mock<Promise<unknown>, unknown[]>;
  get: jest.Mock<Promise<string | null>, [string]>;
  publish: jest.Mock<Promise<unknown>, [string, string]>;
  subscribe: jest.Mock<Promise<SubHandle>, [string, (ch: string, msg: string) => Promise<void>]>;
};

function createRedisMock(): RedisServiceForLock {
  return {
    redisClient: {
      eval: jest.fn<Promise<unknown>, unknown[]>(),
      acquireLockAndGetVal: jest.fn<Promise<[string | null, string | null]>, [string, string]>(),
    },
    set: jest.fn<Promise<unknown>, unknown[]>().mockResolvedValue(undefined),
    get: jest.fn<Promise<string | null>, [string]>(),
    publish: jest.fn<Promise<unknown>, [string, string]>().mockResolvedValue(undefined),
    subscribe: jest
      .fn<Promise<SubHandle>, [string, (ch: string, msg: string) => Promise<void>]>()
      .mockImplementation(() =>
        Promise.resolve({
          unsubscribe: jest.fn<Promise<void>, []>().mockResolvedValue(undefined),
        }),
      ),
  };
}

describe('singleFlightLock', () => {
  let redisService: RedisServiceForLock;

  const callbackOk = jest.fn<Promise<string>, []>();
  const callbackErr = jest.fn<Promise<string>, []>();

  beforeEach(() => {
    redisService = createRedisMock();
    mockRandomUUID.mockReset().mockReturnValue('uuid-1');

    callbackOk.mockReset().mockResolvedValue('result');
    callbackErr.mockReset().mockRejectedValue(new Error('boom'));

    jest.useRealTimers();
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
  });

  // =========================================================
  // Lock acquisition success (producer path)
  // =========================================================
  it('should acquire lock, run callback, publish result, and release lock', async () => {
    // eval calls:
    //   1. SET NX -> returns [acquired, lockVal]
    //   2. finally -> release script -> returns 1
    redisService.redisClient.acquireLockAndGetVal.mockResolvedValueOnce(['OK', 'data-uuid']);
    redisService.redisClient.eval.mockResolvedValueOnce(1);

    const result = await singleFlightLock(redisService as unknown as RedisService, 'my-key', callbackOk);

    expect(callbackOk).toHaveBeenCalled();
    expect(redisService.set).toHaveBeenCalledWith('data-uuid', JSON.stringify({ status: 'ok', data: 'result' }), 20);
    expect(redisService.publish).toHaveBeenCalledWith('channel:my-key', 'data-uuid');
    expect(result).toEqual({ status: 'ok', data: 'result' });
    // release script called with lockKey + lockValue
    expect(redisService.redisClient.eval).toHaveBeenCalledTimes(1);
  });

  it('should publish error result when callback rejects', async () => {
    redisService.redisClient.acquireLockAndGetVal.mockResolvedValueOnce(['OK', 'data-uuid']);
    redisService.redisClient.eval.mockResolvedValueOnce(1);

    const result = await singleFlightLock(redisService as unknown as RedisService, 'my-key', callbackErr);

    expect(result.status).toBe('err');
    expect(result.error).toContain('boom');
    expect(redisService.publish).toHaveBeenCalledWith('channel:my-key', 'data-uuid');
  });

  it('should still release lock even when callback rejects', async () => {
    redisService.redisClient.acquireLockAndGetVal.mockResolvedValueOnce(['OK', 'data-uuid']);
    redisService.redisClient.eval.mockResolvedValueOnce(1);

    await singleFlightLock(redisService as unknown as RedisService, 'my-key', callbackErr);

    // release script must have been called (2nd eval call)
    expect(redisService.redisClient.eval).toHaveBeenCalledTimes(1);
  });

  // =========================================================
  // Redis eval failure
  // =========================================================
  it('should return err when eval returns empty', async () => {
    redisService.redisClient.eval.mockResolvedValueOnce(null);

    const result = await singleFlightLock(redisService as unknown as RedisService, 'my-key', callbackOk);

    expect(result.status).toBe('err');
    expect(callbackOk).not.toHaveBeenCalled();
  });

  it('should return err when eval returns [null, null]', async () => {
    redisService.redisClient.acquireLockAndGetVal.mockResolvedValueOnce([null, null]);

    const result = await singleFlightLock(redisService as unknown as RedisService, 'my-key', callbackOk);

    expect(result.status).toBe('err');
  });

  it('should return err when acquired is falsy but dataKey is also falsy', async () => {
    // Both acquired and dataKey are null -> the early guard `!result[1]` fires,
    // so the util returns the "get redis data failed" error and never reaches
    // the later `else if (dataKey)` fallthrough.
    redisService.redisClient.acquireLockAndGetVal.mockResolvedValueOnce([null, null]);

    const result = await singleFlightLock(redisService as unknown as RedisService, 'my-key', callbackOk);

    expect(result.status).toBe('err');
    expect(result.error).toBe('get redis data failed, please retry again');
    expect(callbackOk).not.toHaveBeenCalled();
  });

  // =========================================================
  // Lock not acquired (follower path)
  // =========================================================
  it('should wait for pub/sub message when lock not acquired', async () => {
    redisService.redisClient.acquireLockAndGetVal.mockResolvedValueOnce([null, 'existing-data-uuid']);
    redisService.get.mockResolvedValueOnce(null);

    let subscribeCb: (ch: string, msg: string) => Promise<void> = () => Promise.resolve();
    let subHandle: SubHandle | undefined;
    redisService.subscribe.mockImplementation((_ch: string, cb: (ch: string, msg: string) => Promise<void>) => {
      subscribeCb = cb;
      subHandle = {
        unsubscribe: jest.fn<Promise<void>, []>().mockResolvedValue(undefined),
      };
      return Promise.resolve(subHandle);
    });

    const promise = singleFlightLock(redisService as unknown as RedisService, 'my-key', callbackOk);

    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    redisService.get.mockResolvedValueOnce(JSON.stringify({ status: 'ok', data: 'shared-result' }));
    await subscribeCb('channel:my-key', 'existing-data-uuid');

    const result = await promise;

    expect(callbackOk).not.toHaveBeenCalled();
    expect(result).toEqual({ status: 'ok', data: 'shared-result' });
    expect(subHandle?.unsubscribe).toHaveBeenCalled();
  });

  it('should return cached data immediately if producer already finished', async () => {
    // 1st eval: lock not acquired, dataKey exists
    redisService.redisClient.acquireLockAndGetVal.mockResolvedValueOnce([null, 'data-uuid']);
    // get(dataKey) -> result already available
    redisService.get.mockResolvedValueOnce(JSON.stringify({ status: 'ok', data: 'cached' }));

    const result = await singleFlightLock(redisService as unknown as RedisService, 'my-key', callbackOk);

    expect(callbackOk).not.toHaveBeenCalled();
    expect(result).toEqual({ status: 'ok', data: 'cached' });
  });

  it('should return err "get data failed" when subscribe fires but data is missing', async () => {
    redisService.redisClient.acquireLockAndGetVal.mockResolvedValueOnce([null, 'data-uuid']);
    redisService.get.mockResolvedValueOnce(null);

    let subscribeCb: (ch: string, msg: string) => Promise<void> = () => Promise.resolve();
    redisService.subscribe.mockImplementation((_ch: string, cb: (ch: string, msg: string) => Promise<void>) => {
      subscribeCb = cb;
      return Promise.resolve({
        unsubscribe: jest.fn<Promise<void>, []>().mockResolvedValue(undefined),
      });
    });

    const promise = singleFlightLock(redisService as unknown as RedisService, 'my-key', callbackOk);

    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    // Producer publishes, but data key is gone
    redisService.get.mockResolvedValueOnce(null);
    await subscribeCb('channel:my-key', 'data-uuid');

    const result = await promise;
    expect(result.status).toBe('err');
    expect(result.error).toBe('get data failed');
  });

  // =========================================================
  // In-memory lockMap (same-process dedupe)
  // =========================================================
  it('should return same in-flight promise for concurrent follower calls on same key', async () => {
    redisService.redisClient.acquireLockAndGetVal.mockResolvedValueOnce([null, 'data-uuid']);
    redisService.get.mockResolvedValueOnce(null);

    let subscribeCb: (ch: string, msg: string) => Promise<void> = () => Promise.resolve();
    let subHandle: SubHandle | undefined;
    redisService.subscribe.mockImplementation((_ch: string, cb: (ch: string, msg: string) => Promise<void>) => {
      subscribeCb = cb;
      subHandle = {
        unsubscribe: jest.fn<Promise<void>, []>().mockResolvedValue(undefined),
      };
      return Promise.resolve(subHandle);
    });

    const p1 = singleFlightLock(redisService as unknown as RedisService, 'dedupe-key', callbackOk);

    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    const p2 = singleFlightLock(redisService as unknown as RedisService, 'dedupe-key', callbackOk);

    expect(redisService.redisClient.acquireLockAndGetVal).toHaveBeenCalledTimes(1);

    redisService.get.mockResolvedValueOnce(JSON.stringify({ status: 'ok', data: 'shared' }));
    await subscribeCb('channel:dedupe-key', 'data-uuid');

    const [r1, r2] = await Promise.all([p1, p2]);

    expect(r1).toEqual({ status: 'ok', data: 'shared' });
    expect(r2).toEqual(r1);
    expect(callbackOk).not.toHaveBeenCalled();
    expect(redisService.redisClient.acquireLockAndGetVal).toHaveBeenCalledTimes(1);
  });

  // =========================================================
  // Defensive guard: malformed cached payload
  // =========================================================
  it('should reject with BadRequestException and clean up when cached payload is malformed (defensive guard)', async () => {
    redisService.redisClient.acquireLockAndGetVal.mockResolvedValueOnce([null, 'data-uuid']);
    redisService.get.mockResolvedValueOnce(JSON.stringify({ data: 'x' }));

    let subHandle: SubHandle | undefined;
    redisService.subscribe.mockImplementation(() => {
      subHandle = {
        unsubscribe: jest.fn<Promise<void>, []>().mockResolvedValue(undefined),
      };
      return Promise.resolve(subHandle);
    });

    await expect(
      singleFlightLock(redisService as unknown as RedisService, 'my-key', callbackOk),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(subHandle?.unsubscribe).toHaveBeenCalled();
    expect(callbackOk).not.toHaveBeenCalled();
  });

  it('should resolve with err payload and clean up when pub/sub payload is malformed (defensive guard)', async () => {
    redisService.redisClient.acquireLockAndGetVal.mockResolvedValueOnce([null, 'data-uuid']);
    redisService.get.mockResolvedValueOnce(null);

    let subscribeCb: (ch: string, msg: string) => Promise<void> = () => Promise.resolve();
    let subHandle: SubHandle | undefined;
    redisService.subscribe.mockImplementation((_ch: string, cb: (ch: string, msg: string) => Promise<void>) => {
      subscribeCb = cb;
      const handle: SubHandle = {
        unsubscribe: jest.fn<Promise<void>, []>().mockResolvedValue(undefined),
      };
      subHandle = handle;
      return Promise.resolve(handle);
    });

    const promise = singleFlightLock(redisService as unknown as RedisService, 'my-key', callbackOk);

    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    // Producer publishes, but the payload on Redis is garbage
    redisService.get.mockResolvedValueOnce('not-json{{{');

    // The subscribe callback throws SyntaxError out to the caller (Redis client),
    // but the `finally` block still runs cleanup() with the default err payload,
    // so the follower promise RESOLVES (not rejects) with { status: 'err', error: 'get data failed' }.
    await expect(subscribeCb('channel:my-key', 'data-uuid')).rejects.toBeInstanceOf(SyntaxError);

    const result = await promise;
    expect(result).toEqual({ status: 'err', error: 'get data failed' });
    expect(subHandle?.unsubscribe).toHaveBeenCalled();
  });

  // =========================================================
  // Timeout
  // =========================================================
  it('should reject with BadRequestException on follower timeout', async () => {
    jest.useFakeTimers();

    redisService.redisClient.acquireLockAndGetVal.mockResolvedValueOnce([null, 'data-uuid']);
    redisService.get.mockResolvedValueOnce(null);

    let subHandle: SubHandle | undefined;
    redisService.subscribe.mockImplementation(() => {
      subHandle = {
        unsubscribe: jest.fn<Promise<void>, []>().mockResolvedValue(undefined),
      };
      return Promise.resolve(subHandle);
    });

    const promise = singleFlightLock(redisService as unknown as RedisService, 'my-key', callbackOk);

    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    jest.advanceTimersByTime(5001);

    await expect(promise).rejects.toBeInstanceOf(BadRequestException);
    expect(subHandle?.unsubscribe).toHaveBeenCalled();

    jest.useRealTimers();
  });
});
