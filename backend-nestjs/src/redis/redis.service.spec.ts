import { ExceptionMessages } from '@/shared/data/common.constant';
import { BadGatewayException, InternalServerErrorException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import Redis from 'ioredis';
import { RedisSubscription } from './constants/redis.data';
import { RedisPipelineMock } from './constants/redis.data.mock';
import { RedisService } from './redis.service';

jest.mock('ioredis');

// ---------------------------------------------------------------
// Module-level mocks
// ---------------------------------------------------------------
const mockGetRedisConfig = jest.fn();

jest.mock('@/shared/configs/redis.config', () => ({
  getRedisConfig: (...args: unknown[]): unknown => mockGetRedisConfig(...args),
}));

// ---------------------------------------------------------------
// Typed helpers
// ---------------------------------------------------------------
type OnHandler = (...args: unknown[]) => void;

type RedisMock = {
  on: jest.Mock<void, [string, OnHandler]>;
  quit: jest.Mock<Promise<string>, []>;
  subscribe: jest.Mock<Promise<unknown>, [string]>;
  unsubscribe: jest.Mock<Promise<unknown>, [string]>;
  publish: jest.Mock<Promise<number>, [string, string]>;
  set: jest.Mock<Promise<unknown>, unknown[]>;
  get: jest.Mock<Promise<string | null>, [string]>;
  del: jest.Mock<Promise<number>, [string]>;
  rpush: jest.Mock<Promise<number>, unknown[]>;
  hsetex: jest.Mock<Promise<number>, unknown[]>;
  hgetex: jest.Mock<Promise<string[]>, unknown[]>;
  hgetdel: jest.Mock<Promise<string[]>, unknown[]>;
  hgetallexp: jest.Mock<Promise<string[] | null>, unknown[]>;
  acquireLockAndGetVal: jest.Mock<Promise<unknown[]>, unknown[]>;
  defineCommand: jest.Mock<void, [string, { lua: string; numberOfKeys: number }]>;
  pipeline: jest.Mock<RedisPipelineMock, []>;
};

function createRedisMock(): RedisMock {
  return {
    on: jest.fn<void, [string, OnHandler]>(),
    quit: jest.fn<Promise<string>, []>().mockResolvedValue('OK'),
    subscribe: jest.fn<Promise<unknown>, [string]>().mockResolvedValue(undefined),
    unsubscribe: jest.fn<Promise<unknown>, [string]>().mockResolvedValue(undefined),
    publish: jest.fn<Promise<number>, [string, string]>().mockResolvedValue(1),
    set: jest.fn<Promise<unknown>, unknown[]>().mockResolvedValue('OK'),
    get: jest.fn<Promise<string | null>, [string]>(),
    del: jest.fn<Promise<number>, [string]>(),
    rpush: jest.fn<Promise<number>, unknown[]>(),
    hsetex: jest.fn<Promise<number>, unknown[]>(),
    hgetex: jest.fn<Promise<string[]>, unknown[]>(),
    hgetdel: jest.fn<Promise<string[]>, unknown[]>(),
    hgetallexp: jest.fn<Promise<string[] | null>, unknown[]>(),
    acquireLockAndGetVal: jest.fn<Promise<unknown[]>, unknown[]>(),
    defineCommand: jest.fn<void, [string, { lua: string; numberOfKeys: number }]>(),
    pipeline: jest.fn<RedisPipelineMock, []>(),
  };
}

function getRegisteredHandler(mock: RedisMock, event: string): OnHandler {
  const call = mock.on.mock.calls.find(([evt]) => evt === event);
  if (!call) throw new Error(`No handler registered for event "${event}"`);
  return call[1];
}

function createPipelineMock(execResult: unknown[]): RedisPipelineMock {
  const pipeline: RedisPipelineMock = {
    del: jest.fn<RedisPipelineMock, [string]>(),
    hset: jest.fn<RedisPipelineMock, [string, Record<string, unknown>]>(),
    hexpire: jest.fn<RedisPipelineMock, [string, number, string, ...unknown[]]>(),
    expire: jest.fn<RedisPipelineMock, [string, number]>(),
    setex: jest.fn<RedisPipelineMock, [string, number, string]>(),
    lrange: jest.fn<RedisPipelineMock, [string, number, number]>(),
    ltrim: jest.fn<RedisPipelineMock, [string, number, number]>(),
    exec: jest.fn<Promise<unknown[]>, []>().mockResolvedValue(execResult),
  };
  pipeline.del.mockReturnValue(pipeline);
  pipeline.hset.mockReturnValue(pipeline);
  pipeline.hexpire.mockReturnValue(pipeline);
  pipeline.expire.mockReturnValue(pipeline);
  pipeline.setex.mockReturnValue(pipeline);
  pipeline.lrange.mockReturnValue(pipeline);
  pipeline.ltrim.mockReturnValue(pipeline);
  return pipeline;
}

function makeCb(): jest.Mock<Promise<void>, [string, string]> {
  return jest.fn<Promise<void>, [string, string]>().mockResolvedValue(undefined);
}

describe('RedisService', () => {
  let service: RedisService;
  let module: TestingModule;

  let clientMock: RedisMock;
  let pubSubMock: RedisMock;

  beforeEach(async () => {
    clientMock = createRedisMock();
    pubSubMock = createRedisMock();

    let callCount = 0;
    (Redis as unknown as jest.Mock).mockImplementation(() => {
      const instance = callCount === 0 ? clientMock : pubSubMock;
      callCount += 1;
      return instance;
    });

    mockGetRedisConfig.mockReturnValue({ host: 'localhost', port: 6379 });

    module = await Test.createTestingModule({
      providers: [RedisService],
    }).compile();

    service = module.get<RedisService>(RedisService);
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // =========================================================
  // lifecycle
  // =========================================================
  describe('lifecycle', () => {
    it('should create client and pubSubClient with redis config', () => {
      service.onModuleInit();

      expect(mockGetRedisConfig).toHaveBeenCalledTimes(2);
      expect(clientMock.on).toHaveBeenCalledWith('ready', expect.any(Function));
      expect(clientMock.on).toHaveBeenCalledWith('close', expect.any(Function));
      expect(pubSubMock.on).toHaveBeenCalledWith('message', expect.any(Function));
      expect(pubSubMock.on).toHaveBeenCalledWith('ready', expect.any(Function));
      expect(pubSubMock.on).toHaveBeenCalledWith('error', expect.any(Function));
    });

    it('should define custom commands on client', () => {
      service.onModuleInit();

      expect(clientMock.defineCommand).toHaveBeenCalledWith('hgetallexp', {
        lua: expect.stringContaining('HGETALL') as string,
        numberOfKeys: 1,
      });
      expect(clientMock.defineCommand).toHaveBeenCalledWith('acquireLockAndGetVal', {
        lua: expect.stringContaining('set') as string,
        numberOfKeys: 2,
      });
    });

    it('should expose client via redisClient getter', () => {
      service.onModuleInit();
      expect(service.redisClient).toBe(clientMock);
    });

    it('should run ready callbacks when client ready fires', async () => {
      service.onModuleInit();
      const onReady = jest.fn<Promise<void>, []>().mockResolvedValue(undefined);
      await service.subscribeOnReadyEvent(onReady);

      expect(onReady).not.toHaveBeenCalled();

      getRegisteredHandler(clientMock, 'ready')();
      await Promise.resolve();

      expect(onReady).toHaveBeenCalled();
    });

    it('should mark client not ready on close', async () => {
      service.onModuleInit();
      getRegisteredHandler(clientMock, 'ready')();
      await Promise.resolve();

      getRegisteredHandler(clientMock, 'close')();
      await Promise.resolve();

      const cb = jest.fn<Promise<void>, []>().mockResolvedValue(undefined);
      await service.subscribeOnReadyEvent(cb);
      expect(cb).not.toHaveBeenCalled();
    });

    it('should quit both clients on destroy', async () => {
      service.onModuleInit();
      await service.onModuleDestroy();

      expect(clientMock.quit).toHaveBeenCalled();
      expect(pubSubMock.quit).toHaveBeenCalled();
    });

    it('should swallow quit errors and log', async () => {
      clientMock.quit.mockRejectedValueOnce(new Error('quit fail'));
      pubSubMock.quit.mockRejectedValueOnce(new Error('quit fail'));
      service.onModuleInit();

      await expect(service.onModuleDestroy()).resolves.toBeUndefined();
    });
  });

  // =========================================================
  // transfromData
  // =========================================================
  describe('transfromData', () => {
    it('should return string as-is', () => {
      expect(service.transfromData('abc')).toBe('abc');
    });

    it('should return number as-is', () => {
      expect(service.transfromData(42)).toBe(42);
    });

    it('should stringify object', () => {
      expect(service.transfromData({ a: 1 })).toBe('{"a":1}');
    });

    it('should stringify array', () => {
      expect(service.transfromData([1, 2])).toBe('[1,2]');
    });

    it('should throw for null', () => {
      expect(() => service.transfromData(null)).toThrow(InternalServerErrorException);
    });

    it('should throw for boolean', () => {
      expect(() => service.transfromData(true)).toThrow(InternalServerErrorException);
    });

    it('should throw for undefined', () => {
      expect(() => service.transfromData(undefined)).toThrow(InternalServerErrorException);
    });
  });

  // =========================================================
  // onMessage (via pubSub 'message' handler)
  // =========================================================
  describe('onMessage (via pubSub message handler)', () => {
    let messageHandler: OnHandler;

    beforeEach(() => {
      service.onModuleInit();
      messageHandler = getRegisteredHandler(pubSubMock, 'message');
    });

    it('should unsubscribe when no callbacks registered for channel', async () => {
      messageHandler('orphan-channel', 'msg');
      await Promise.resolve();
      await Promise.resolve();

      expect(pubSubMock.unsubscribe).toHaveBeenCalledWith('orphan-channel');
    });

    it('should invoke all callbacks for a channel', async () => {
      const cb1 = makeCb();
      const cb2 = makeCb();
      await service.subscribe('chan', cb1);
      await service.subscribe('chan', cb2);

      messageHandler('chan', 'payload');
      await Promise.resolve();
      await Promise.resolve();

      expect(cb1).toHaveBeenCalledWith('chan', 'payload');
      expect(cb2).toHaveBeenCalledWith('chan', 'payload');
    });

    it('should swallow callback errors and continue', async () => {
      const cb1 = jest.fn<Promise<void>, [string, string]>().mockRejectedValue(new Error('boom'));
      const cb2 = makeCb();
      await service.subscribe('chan', cb1);
      await service.subscribe('chan', cb2);

      messageHandler('chan', 'payload');
      await Promise.resolve();
      await Promise.resolve();

      expect(cb2).toHaveBeenCalled();
    });

    it('should not invoke callback after it has been unsubscribed', async () => {
      const cb = makeCb();
      const sub = await service.subscribe('chan', cb);
      await sub.unsubscribe();

      messageHandler('chan', 'payload');
      await Promise.resolve();
      await Promise.resolve();

      expect(cb).not.toHaveBeenCalled();
    });
  });

  // =========================================================
  // subscribe / unsubscribe
  // =========================================================
  describe('subscribe', () => {
    beforeEach(() => service.onModuleInit());

    it('should subscribe to redis channel on first subscriber and return handle', async () => {
      const cb = makeCb();
      const sub = await service.subscribe('chan', cb);

      expect(pubSubMock.subscribe).toHaveBeenCalledWith('chan');
      expect(sub.channel).toBe('chan');
      expect(typeof sub.unsubscribe).toBe('function');
    });

    it('should NOT re-subscribe when channel already has subscribers', async () => {
      const cb1 = makeCb();
      const cb2 = makeCb();
      await service.subscribe('chan', cb1);
      await service.subscribe('chan', cb2);

      expect(pubSubMock.subscribe).toHaveBeenCalledTimes(1);
    });

    it('should throw BadGatewayException and clean up map when subscribe fails', async () => {
      pubSubMock.subscribe.mockRejectedValueOnce(new Error('sub fail'));
      const cb = makeCb();

      const promise = service.subscribe('chan', cb);

      await expect(promise).rejects.toBeInstanceOf(BadGatewayException);
      await expect(promise).rejects.toThrow(
        ExceptionMessages.SUBSCRIBE_FAILED.replace('{channel}', 'chan').replace('{err}', 'Error: sub fail'),
      );
    });
  });

  describe('unsubscribe', () => {
    beforeEach(() => service.onModuleInit());

    it('should do nothing when channel has no subscribers', async () => {
      await service.unsubscribe('chan', makeCb());
      expect(pubSubMock.unsubscribe).not.toHaveBeenCalled();
    });

    it('should do nothing when callback not found', async () => {
      const cb1 = makeCb();
      await service.subscribe('chan', cb1);

      await service.unsubscribe('chan', makeCb());
      expect(pubSubMock.unsubscribe).not.toHaveBeenCalled();
    });

    it('should remove callback and unsubscribe when last callback removed', async () => {
      const cb = makeCb();
      await service.subscribe('chan', cb);

      await service.unsubscribe('chan', cb);
      expect(pubSubMock.unsubscribe).toHaveBeenCalledWith('chan');
    });

    it('should NOT unsubscribe when other callbacks remain', async () => {
      const cb1 = makeCb();
      const cb2 = makeCb();
      await service.subscribe('chan', cb1);
      await service.subscribe('chan', cb2);

      await service.unsubscribe('chan', cb1);
      expect(pubSubMock.unsubscribe).not.toHaveBeenCalled();
    });

    it('should be idempotent', async () => {
      const cb = makeCb();
      await service.subscribe('chan', cb);

      await service.unsubscribe('chan', cb);
      await service.unsubscribe('chan', cb);

      expect(pubSubMock.unsubscribe).toHaveBeenCalledTimes(1);
    });

    it('should swallow unsubscribe errors', async () => {
      const cb = makeCb();
      await service.subscribe('chan', cb);
      pubSubMock.unsubscribe.mockRejectedValueOnce(new Error('unsub fail'));

      await expect(service.unsubscribe('chan', cb)).resolves.toBeUndefined();
    });
  });

  // =========================================================
  // RedisSubscription handle
  // =========================================================
  describe('RedisSubscription handle', () => {
    beforeEach(() => service.onModuleInit());

    it('unsubscribe() should delegate to service.unsubscribe with same cb ref', async () => {
      const cb = makeCb();
      const sub: RedisSubscription = await service.subscribe('chan', cb);
      const spy = jest.spyOn(service, 'unsubscribe');

      await sub.unsubscribe();

      expect(spy).toHaveBeenCalledWith('chan', cb);
    });

    it('unsubscribe() should stop message delivery to that callback', async () => {
      const messageHandler = getRegisteredHandler(pubSubMock, 'message');
      const cb1 = makeCb();
      const cb2 = makeCb();
      const sub1 = await service.subscribe('chan', cb1);
      await service.subscribe('chan', cb2);

      await sub1.unsubscribe();

      messageHandler('chan', 'payload');
      await Promise.resolve();
      await Promise.resolve();

      expect(cb1).not.toHaveBeenCalled();
      expect(cb2).toHaveBeenCalledWith('chan', 'payload');
    });

    it('unsubscribe() twice should be safe', async () => {
      const cb = makeCb();
      const sub = await service.subscribe('chan', cb);

      await sub.unsubscribe();
      await expect(sub.unsubscribe()).resolves.toBeUndefined();

      expect(pubSubMock.unsubscribe).toHaveBeenCalledTimes(1);
    });
  });

  // =========================================================
  // ready event
  // =========================================================
  describe('subscribeOnReadyEvent', () => {
    it('should invoke callback immediately if client already ready', async () => {
      service.onModuleInit();
      getRegisteredHandler(clientMock, 'ready')();
      await Promise.resolve();

      const cb = jest.fn<Promise<void>, []>().mockResolvedValue(undefined);
      await service.subscribeOnReadyEvent(cb);

      expect(cb).toHaveBeenCalled();
    });

    it('should not invoke callback if client not ready yet', async () => {
      service.onModuleInit();

      const cb = jest.fn<Promise<void>, []>().mockResolvedValue(undefined);
      await service.subscribeOnReadyEvent(cb);

      expect(cb).not.toHaveBeenCalled();
    });
  });

  describe('unsubscribeOnReadyEvent', () => {
    it('should remove callback from ready set', async () => {
      service.onModuleInit();
      const cb = jest.fn<Promise<void>, []>().mockResolvedValue(undefined);
      await service.subscribeOnReadyEvent(cb);
      service.unsubscribeOnReadyEvent(cb);

      getRegisteredHandler(clientMock, 'ready')();
      await Promise.resolve();

      expect(cb).not.toHaveBeenCalled();
    });
  });

  // =========================================================
  // publish
  // =========================================================
  describe('publish', () => {
    it('should publish via pubSubClient', async () => {
      service.onModuleInit();
      await service.publish('chan', 'msg');
      expect(pubSubMock.publish).toHaveBeenCalledWith('chan', 'msg');
    });
  });

  // =========================================================
  // hsetex
  // =========================================================
  describe('hsetex', () => {
    beforeEach(() => service.onModuleInit());

    it('should call client.hsetex with EX/FIELDS args', async () => {
      clientMock.hsetex.mockResolvedValue(1);

      await service.hsetex('hkey', 'field', 'value', 60);

      expect(clientMock.hsetex).toHaveBeenCalledWith('hkey', 'EX', 60, 'FIELDS', 1, 'field', 'value');
    });

    it('should throw InternalServerError when res is 0', async () => {
      clientMock.hsetex.mockResolvedValue(0);

      await expect(service.hsetex('hkey', 'field', 'value', 60)).rejects.toBeInstanceOf(InternalServerErrorException);
    });
  });

  // =========================================================
  // hgetex
  // =========================================================
  describe('hgetex', () => {
    beforeEach(() => service.onModuleInit());

    it('should call client.hgetex and return first element', async () => {
      clientMock.hgetex.mockResolvedValue(['value']);

      const result = await service.hgetex('hkey', 'field', 60);

      expect(clientMock.hgetex).toHaveBeenCalledWith('hkey', 'EX', 60, 'FIELDS', 1, 'field');
      expect(result).toBe('value');
    });

    it('should return null when result array is empty', async () => {
      clientMock.hgetex.mockResolvedValue([]);

      expect(await service.hgetex('hkey', 'field', 60)).toBeNull();
    });
  });

  // =========================================================
  // hgetdel
  // =========================================================
  describe('hgetdel', () => {
    beforeEach(() => service.onModuleInit());

    it('should call client.hgetdel and return first element', async () => {
      clientMock.hgetdel.mockResolvedValue(['value']);

      const result = await service.hgetdel('hkey', 'field');

      expect(clientMock.hgetdel).toHaveBeenCalledWith('hkey', 'FIELDS', 1, 'field');
      expect(result).toBe('value');
    });

    it('should return null when result array is empty', async () => {
      clientMock.hgetdel.mockResolvedValue([]);

      expect(await service.hgetdel('hkey', 'field')).toBeNull();
    });
  });

  // =========================================================
  // hsetIfExist
  // =========================================================
  describe('hsetIfExist', () => {
    beforeEach(() => service.onModuleInit());

    it('should call client.hsetex with FXX flag and return result', async () => {
      clientMock.hsetex.mockResolvedValue(1);

      const result = await service.hsetIfExist('hkey', 'field', 'value');

      expect(clientMock.hsetex).toHaveBeenCalledWith('hkey', 'FXX', 'FIELDS', 1, 'field', 'value');
      expect(result).toBe(1);
    });
  });

  // =========================================================
  // hgetallEx
  // =========================================================
  describe('hgetallEx', () => {
    beforeEach(() => service.onModuleInit());

    it('should return {} when custom command returns null', async () => {
      clientMock.hgetallexp.mockResolvedValue(null);
      expect(await service.hgetallEx('hkey', 60)).toEqual({});
    });

    it('should return {} when custom command returns empty array', async () => {
      clientMock.hgetallexp.mockResolvedValue([]);
      expect(await service.hgetallEx('hkey', 60)).toEqual({});
    });

    it('should parse flat array to record', async () => {
      clientMock.hgetallexp.mockResolvedValue(['k1', 'v1', 'k2', 'v2']);

      const result = await service.hgetallEx('hkey', 60);

      expect(clientMock.hgetallexp).toHaveBeenCalledWith('hkey', 60);
      expect(result).toEqual({ k1: 'v1', k2: 'v2' });
    });

    it('should skip entries with non-string key or value', async () => {
      clientMock.hgetallexp.mockResolvedValue(['k1', 'v1', 2, 'v2', 'k3', 3] as unknown as string[]);

      const result = await service.hgetallEx('hkey', 60);

      expect(result).toEqual({ k1: 'v1' });
    });
  });

  // =========================================================
  // set / get / del / rpush
  // =========================================================
  describe('set', () => {
    beforeEach(() => service.onModuleInit());

    it('should set with EX when seconds provided', async () => {
      await service.set('key', 'value', 60);
      expect(clientMock.set).toHaveBeenCalledWith('key', 'value', 'EX', 60);
    });

    it('should set without EX when seconds not provided', async () => {
      await service.set('key', 'value');
      expect(clientMock.set).toHaveBeenCalledWith('key', 'value');
    });

    it('should stringify object value', async () => {
      await service.set('key', { a: 1 });
      expect(clientMock.set).toHaveBeenCalledWith('key', '{"a":1}');
    });
  });

  describe('get', () => {
    beforeEach(() => service.onModuleInit());

    it('should return value from client.get', async () => {
      clientMock.get.mockResolvedValue('val');
      expect(await service.get('key')).toBe('val');
    });

    it('should return null when not found', async () => {
      clientMock.get.mockResolvedValue(null);
      expect(await service.get('key')).toBeNull();
    });

    it('should return null and log when client.get throws', async () => {
      clientMock.get.mockRejectedValue(new Error('redis down'));
      expect(await service.get('key')).toBeNull();
    });
  });

  describe('del', () => {
    beforeEach(() => service.onModuleInit());

    it('should return number of deleted keys', async () => {
      clientMock.del.mockResolvedValue(1);
      expect(await service.del('key')).toBe(1);
    });
  });

  describe('rpush', () => {
    beforeEach(() => service.onModuleInit());

    it('should stringify non-string data and return length', async () => {
      clientMock.rpush.mockResolvedValue(3);

      const result = await service.rpush('list', { a: 1 });

      expect(clientMock.rpush).toHaveBeenCalledWith('list', '{"a":1}');
      expect(result).toBe(3);
    });

    it('should pass string data through', async () => {
      clientMock.rpush.mockResolvedValue(1);

      await service.rpush('list', 'raw');

      expect(clientMock.rpush).toHaveBeenCalledWith('list', 'raw');
    });
  });

  // =========================================================
  // lget
  // =========================================================
  describe('lget', () => {
    beforeEach(() => service.onModuleInit());

    it('should lrange + ltrim when pop=true and return data', async () => {
      const pipeline = createPipelineMock([
        [null, ['a', 'b']],
        [null, 'OK'],
      ]);
      clientMock.pipeline.mockReturnValue(pipeline);

      const result = await service.lget('list', 2, true);

      expect(pipeline.lrange).toHaveBeenCalledWith('list', 0, 1);
      expect(pipeline.ltrim).toHaveBeenCalledWith('list', 2, -1);
      expect(result).toEqual(['a', 'b']);
    });

    it('should NOT ltrim when pop=false', async () => {
      const pipeline = createPipelineMock([[null, ['a', 'b']]]);
      clientMock.pipeline.mockReturnValue(pipeline);

      await service.lget('list', 2, false);

      expect(pipeline.ltrim).not.toHaveBeenCalled();
    });

    it('should use default size 500 when not provided', async () => {
      const pipeline = createPipelineMock([[null, []]]);
      clientMock.pipeline.mockReturnValue(pipeline);

      await service.lget('list');

      expect(pipeline.lrange).toHaveBeenCalledWith('list', 0, 499);
      expect(pipeline.ltrim).toHaveBeenCalledWith('list', 500, -1);
    });

    it('should return [] when exec returns null', async () => {
      clientMock.pipeline.mockReturnValue(createPipelineMock(null as unknown as unknown[]));

      const result = await service.lget('list');
      expect(result).toEqual([]);
    });
  });
});
