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
type RedisServiceForLock = {
  redisClient: {
    eval: jest.Mock<Promise<unknown>, unknown[]>;
  };
  set: jest.Mock<Promise<unknown>, unknown[]>;
  get: jest.Mock<Promise<string | null>, [string]>;
  publish: jest.Mock<Promise<unknown>, [string, string]>;
  subscribe: jest.Mock<Promise<string>, [string, (ch: string, msg: string) => Promise<void>]>;
  unsubscribe: jest.Mock<Promise<void>, [string, string]>;
};

function createRedisMock(): RedisServiceForLock {
  return {
    redisClient: {
      eval: jest.fn<Promise<unknown>, unknown[]>(),
    },
    set: jest.fn<Promise<unknown>, unknown[]>().mockResolvedValue(undefined),
    get: jest.fn<Promise<string | null>, [string]>(),
    publish: jest.fn<Promise<unknown>, [string, string]>().mockResolvedValue(undefined),
    subscribe: jest
      .fn<Promise<string>, [string, (ch: string, msg: string) => Promise<void>]>()
      .mockResolvedValue('client-id'),
    unsubscribe: jest.fn<Promise<void>, [string, string]>().mockResolvedValue(undefined),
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
    redisService.redisClient.eval.mockResolvedValueOnce(['OK', 'data-uuid']).mockResolvedValueOnce(1);

    const result = await singleFlightLock(redisService as unknown as RedisService, 'my-key', callbackOk);

    expect(callbackOk).toHaveBeenCalled();
    expect(redisService.set).toHaveBeenCalledWith('data-uuid', JSON.stringify({ status: 'ok', data: 'result' }), 20);
    expect(redisService.publish).toHaveBeenCalledWith('channel:my-key', 'data-uuid');
    expect(result).toEqual({ status: 'ok', data: 'result' });
    // release script called with lockKey + lockValue
    expect(redisService.redisClient.eval).toHaveBeenCalledTimes(2);
  });

  it('should publish error result when callback rejects', async () => {
    redisService.redisClient.eval.mockResolvedValueOnce(['OK', 'data-uuid']).mockResolvedValueOnce(1);

    const result = await singleFlightLock(redisService as unknown as RedisService, 'my-key', callbackErr);

    expect(result.status).toBe('err');
    expect(result.error).toContain('boom');
    expect(redisService.publish).toHaveBeenCalledWith('channel:my-key', 'data-uuid');
  });

  it('should still release lock even when callback rejects', async () => {
    redisService.redisClient.eval.mockResolvedValueOnce(['OK', 'data-uuid']).mockResolvedValueOnce(1);

    await singleFlightLock(redisService as unknown as RedisService, 'my-key', callbackErr);

    // release script must have been called (2nd eval call)
    expect(redisService.redisClient.eval).toHaveBeenCalledTimes(2);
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
    redisService.redisClient.eval.mockResolvedValueOnce([null, null]);

    const result = await singleFlightLock(redisService as unknown as RedisService, 'my-key', callbackOk);

    expect(result.status).toBe('err');
  });

  // =========================================================
  // Lock not acquired (follower path)
  // =========================================================
  it('should wait for pub/sub message when lock not acquired', async () => {
    jest.useFakeTimers();

    // 1st eval: lock not acquired, returns existing dataKey
    redisService.redisClient.eval.mockResolvedValueOnce([null, 'existing-data-uuid']);
    // get(dataKey) -> not yet available -> null (forces subscribe + wait)
    redisService.get.mockResolvedValueOnce(null);

    // Capture subscribe callback so we can fire it later
    let subscribeCb: (ch: string, msg: string) => Promise<void> = () => Promise.resolve();
    redisService.subscribe.mockImplementation((_ch: string, cb: (ch: string, msg: string) => Promise<void>) => {
      subscribeCb = cb;
      return Promise.resolve('client-id');
    });
    const promise = singleFlightLock(redisService as unknown as RedisService, 'my-key', callbackOk);

    // Flush microtasks so subscribe + get run
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    // Simulate producer publishing: get returns the result payload
    redisService.get.mockResolvedValueOnce(JSON.stringify({ status: 'ok', data: 'shared-result' }));
    await subscribeCb('channel:my-key', 'existing-data-uuid');

    const result = await promise;

    expect(callbackOk).not.toHaveBeenCalled();
    expect(result).toEqual({ status: 'ok', data: 'shared-result' });
    expect(redisService.unsubscribe).toHaveBeenCalledWith('channel:my-key', 'client-id');
  });

  it('should return cached data immediately if producer already finished', async () => {
    // 1st eval: lock not acquired, dataKey exists
    redisService.redisClient.eval.mockResolvedValueOnce([null, 'data-uuid']);
    // get(dataKey) -> result already available
    redisService.get.mockResolvedValueOnce(JSON.stringify({ status: 'ok', data: 'cached' }));

    const result = await singleFlightLock(redisService as unknown as RedisService, 'my-key', callbackOk);

    expect(callbackOk).not.toHaveBeenCalled();
    expect(result).toEqual({ status: 'ok', data: 'cached' });
  });

  // =========================================================
  // In-memory lockMap (same-process dedupe)
  // =========================================================
  it('should return same in-flight promise for concurrent calls on same key', async () => {
    // First call acquires lock and runs slow callback
    redisService.redisClient.eval.mockResolvedValueOnce(['OK', 'data-uuid']).mockResolvedValueOnce(1);

    const Callback2 = jest.fn<Promise<string>, []>(
      () =>
        new Promise<string>((resolve) => {
          resolve('shared');
        }),
    );

    const r1 = await singleFlightLock(redisService as unknown as RedisService, 'my-key', Callback2);
    redisService.get.mockResolvedValueOnce(JSON.stringify({ status: 'ok', data: 'shared' }));
    redisService.redisClient.eval.mockResolvedValueOnce([null, 'data-uuid']).mockResolvedValueOnce(1);
    // Second call on same key should hit lockMap
    const r2 = await singleFlightLock(redisService as unknown as RedisService, 'my-key', callbackOk);

    expect(r1).toEqual({ status: 'ok', data: 'shared' });
    expect(r2).toEqual(r1);
    expect(callbackOk).not.toHaveBeenCalled(); // second call reused first's result
  });

  it('should reject with BadRequestException on follower timeout', async () => {
    jest.useFakeTimers();

    redisService.redisClient.eval.mockResolvedValueOnce([null, 'data-uuid']);
    redisService.get.mockResolvedValueOnce(null); // not ready

    // subscribe never fires -> timeout fires at 5000ms
    const promise = singleFlightLock(redisService as unknown as RedisService, 'my-key', callbackOk);

    // Flush microtasks
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    // Advance timer past 5000ms
    jest.advanceTimersByTime(5001);

    await expect(promise).rejects.toBeInstanceOf(BadRequestException);
  });
});
