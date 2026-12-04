import { ExceptionMessages } from '@/shared/data/common.constant';
import { BadGatewayException, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import Redis from 'ioredis';
import { RedisPipelineMock } from './constants/redis.data.mock';
import { RedisService } from './redis.service';

jest.mock('ioredis');

// ---------------------------------------------------------------
// Module-level mocks
// ---------------------------------------------------------------
const mockRandomUUID = jest.fn();
const mockGetRedisConfig = jest.fn();

jest.mock('crypto', () => {
  const actual: Record<string, unknown> = jest.requireActual('crypto');
  return {
    ...actual,
    randomUUID: (...args: unknown[]): unknown => mockRandomUUID(...args),
  };
});

jest.mock('@/shared/configs/redis.config', () => ({
  getRedisConfig: (...args: unknown[]): unknown => mockGetRedisConfig(...args),
}));

// ---------------------------------------------------------------
// Typed helpers (avoid `any` from mock.calls)
// ---------------------------------------------------------------
type OnHandler = (...args: unknown[]) => void;

type RedisMock = {
  on: jest.Mock<void, [string, OnHandler]>;
  quit: jest.Mock<Promise<string>, []>;
  subscribe: jest.Mock<Promise<unknown>, [string]>;
  unsubscribe: jest.Mock<Promise<unknown>, [string]>;
  publish: jest.Mock<Promise<number>, [string, string]>;
  eval: jest.Mock<Promise<unknown>, unknown[]>;
  set: jest.Mock<Promise<unknown>, unknown[]>;
  get: jest.Mock<Promise<string | null>, [string]>;
  del: jest.Mock<Promise<number>, [string]>;
  rpush: jest.Mock<Promise<number>, unknown[]>;
  pipeline: jest.Mock<RedisPipelineMock, []>;
};

function createRedisMock(): RedisMock {
  return {
    on: jest.fn<void, [string, OnHandler]>(),
    quit: jest.fn<Promise<string>, []>().mockResolvedValue('OK'),
    subscribe: jest.fn<Promise<unknown>, [string]>().mockResolvedValue(undefined),
    unsubscribe: jest.fn<Promise<unknown>, [string]>().mockResolvedValue(undefined),
    publish: jest.fn<Promise<number>, [string, string]>().mockResolvedValue(1),
    eval: jest.fn<Promise<unknown>, unknown[]>(),
    set: jest.fn<Promise<unknown>, unknown[]>().mockResolvedValue('OK'),
    get: jest.fn<Promise<string | null>, [string]>(),
    del: jest.fn<Promise<number>, [string]>(),
    rpush: jest.fn<Promise<number>, unknown[]>(),
    pipeline: jest.fn<RedisPipelineMock, []>(),
  };
}

/**
 * Extract a registered handler by event name.
 * Typed to avoid `no-unsafe-assignment` from `mock.calls[i][1]`.
 */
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

describe('RedisService', () => {
  let service: RedisService;
  let module: TestingModule;
  let configService: { get: jest.Mock; getOrThrow: jest.Mock };

  let clientMock: RedisMock;
  let pubSubMock: RedisMock;

  beforeEach(async () => {
    clientMock = createRedisMock();
    pubSubMock = createRedisMock();

    // ioredis constructor: first call -> client, second -> pubSubClient
    let callCount = 0;
    (Redis as unknown as jest.Mock).mockImplementation(() => {
      const instance = callCount === 0 ? clientMock : pubSubMock;
      callCount += 1;
      return instance;
    });

    mockGetRedisConfig.mockReturnValue({ host: 'localhost', port: 6379 });
    mockRandomUUID.mockReset().mockReturnValue('client-uuid-1');

    configService = {
      get: jest.fn(),
      getOrThrow: jest.fn(),
    };

    module = await Test.createTestingModule({
      providers: [RedisService, { provide: ConfigService, useValue: configService }],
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
      expect(pubSubMock.on).toHaveBeenCalledWith('error', expect.any(Function));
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

      const readyHandler = getRegisteredHandler(clientMock, 'ready');
      readyHandler();

      expect(onReady).toHaveBeenCalled();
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
      const cb1 = jest.fn<Promise<void>, [string, string]>().mockResolvedValue(undefined);
      const cb2 = jest.fn<Promise<void>, [string, string]>().mockResolvedValue(undefined);
      mockRandomUUID.mockReturnValueOnce('c1').mockReturnValueOnce('c2');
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
      const cb2 = jest.fn<Promise<void>, [string, string]>().mockResolvedValue(undefined);
      mockRandomUUID.mockReturnValueOnce('c1').mockReturnValueOnce('c2');
      await service.subscribe('chan', cb1);
      await service.subscribe('chan', cb2);

      messageHandler('chan', 'payload');
      await Promise.resolve();
      await Promise.resolve();

      expect(cb2).toHaveBeenCalled();
    });
  });

  // =========================================================
  // subscribe / unsubscribe
  // =========================================================
  describe('subscribe', () => {
    beforeEach(() => service.onModuleInit());

    it('should subscribe to redis channel on first subscriber and return clientId', async () => {
      mockRandomUUID.mockReturnValue('client-1');
      const cb = jest.fn<Promise<void>, [string, string]>().mockResolvedValue(undefined);

      const id = await service.subscribe('chan', cb);

      expect(pubSubMock.subscribe).toHaveBeenCalledWith('chan');
      expect(id).toBe('client-1');
    });

    it('should NOT re-subscribe when channel already has subscribers', async () => {
      mockRandomUUID.mockReturnValueOnce('client-1').mockReturnValueOnce('client-2');
      const cb = jest.fn<Promise<void>, [string, string]>().mockResolvedValue(undefined);
      await service.subscribe('chan', cb);
      await service.subscribe('chan', cb);

      expect(pubSubMock.subscribe).toHaveBeenCalledTimes(1);
    });

    it('should throw BadGatewayException and clean up map when subscribe fails', async () => {
      pubSubMock.subscribe.mockRejectedValueOnce(new Error('sub fail'));
      const cb = jest.fn<Promise<void>, [string, string]>().mockResolvedValue(undefined);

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
      await service.unsubscribe('chan', 'client-x');

      expect(pubSubMock.unsubscribe).not.toHaveBeenCalled();
    });

    it('should do nothing when clientId not found', async () => {
      mockRandomUUID.mockReturnValue('client-1');
      const cb = jest.fn<Promise<void>, [string, string]>().mockResolvedValue(undefined);
      await service.subscribe('chan', cb);

      await service.unsubscribe('chan', 'unknown-client');

      expect(pubSubMock.unsubscribe).not.toHaveBeenCalled();
    });

    it('should remove client and unsubscribe when last client removed', async () => {
      mockRandomUUID.mockReturnValue('client-1');
      const cb = jest.fn<Promise<void>, [string, string]>().mockResolvedValue(undefined);
      await service.subscribe('chan', cb);

      await service.unsubscribe('chan', 'client-1');

      expect(pubSubMock.unsubscribe).toHaveBeenCalledWith('chan');
    });

    it('should NOT unsubscribe when other clients remain', async () => {
      mockRandomUUID.mockReturnValueOnce('client-1').mockReturnValueOnce('client-2');
      const cb = jest.fn<Promise<void>, [string, string]>().mockResolvedValue(undefined);
      await service.subscribe('chan', cb);
      await service.subscribe('chan', cb);

      await service.unsubscribe('chan', 'client-1');

      expect(pubSubMock.unsubscribe).not.toHaveBeenCalled();
    });

    it('should swallow unsubscribe errors', async () => {
      mockRandomUUID.mockReturnValue('client-1');
      const cb = jest.fn<Promise<void>, [string, string]>().mockResolvedValue(undefined);
      await service.subscribe('chan', cb);
      pubSubMock.unsubscribe.mockRejectedValueOnce(new Error('unsub fail'));

      await expect(service.unsubscribe('chan', 'client-1')).resolves.toBeUndefined();
    });
  });

  // =========================================================
  // subscribeOnReadyEvent / unsubscribeOnReadyEvent
  // =========================================================
  describe('subscribeOnReadyEvent', () => {
    it('should invoke callback immediately if client already ready', async () => {
      service.onModuleInit();
      const readyHandler = getRegisteredHandler(clientMock, 'ready');
      readyHandler();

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

      const readyHandler = getRegisteredHandler(clientMock, 'ready');
      readyHandler();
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

    it('should pipeline hset + hexpire and resolve when OK', async () => {
      const pipeline = createPipelineMock([
        [null, 1],
        [null, 1],
      ]);
      clientMock.pipeline.mockReturnValue(pipeline);

      await service.hsetex('hkey', 'field', 'value', 60);

      expect(pipeline.hset).toHaveBeenCalledWith('hkey', { field: 'value' });
      expect(pipeline.hexpire).toHaveBeenCalledWith('hkey', 60, 'FIELDS', 1, 'field');
      expect(pipeline.exec).toHaveBeenCalled();
    });

    it('should throw when pipeline returns null', async () => {
      clientMock.pipeline.mockReturnValue(createPipelineMock(null as unknown as unknown[]));

      await expect(service.hsetex('hkey', 'field', 'value', 60)).rejects.toBeInstanceOf(InternalServerErrorException);
    });

    it('should throw when any pipeline result has an error', async () => {
      clientMock.pipeline.mockReturnValue(
        createPipelineMock([
          [new Error('boom'), null],
          [null, 1],
        ]),
      );

      await expect(service.hsetex('hkey', 'field', 'value', 60)).rejects.toBeInstanceOf(InternalServerErrorException);
    });
  });

  // =========================================================
  // hgetex
  // =========================================================
  describe('hgetex', () => {
    beforeEach(() => service.onModuleInit());

    it('should return string result from eval', async () => {
      clientMock.eval.mockResolvedValue('value');
      expect(await service.hgetex('hkey', 'field', 60)).toBe('value');
    });

    it('should return number result from eval', async () => {
      clientMock.eval.mockResolvedValue(42);
      expect(await service.hgetex('hkey', 'field', 60)).toBe(42);
    });

    it('should return null for null result', async () => {
      clientMock.eval.mockResolvedValue(null);
      expect(await service.hgetex('hkey', 'field', 60)).toBeNull();
    });

    it('should return null for non-string/number result', async () => {
      clientMock.eval.mockResolvedValue(['array']);
      expect(await service.hgetex('hkey', 'field', 60)).toBeNull();
    });
  });

  // =========================================================
  // hgetdel
  // =========================================================
  describe('hgetdel', () => {
    beforeEach(() => service.onModuleInit());

    it('should return string result', async () => {
      clientMock.eval.mockResolvedValue('value');
      expect(await service.hgetdel('hkey', 'field')).toBe('value');
    });

    it('should return number result', async () => {
      clientMock.eval.mockResolvedValue(7);
      expect(await service.hgetdel('hkey', 'field')).toBe(7);
    });

    it('should return null when result is null', async () => {
      clientMock.eval.mockResolvedValue(null);
      expect(await service.hgetdel('hkey', 'field')).toBeNull();
    });

    it('should return null when result is not string/number/null', async () => {
      clientMock.eval.mockResolvedValue({ weird: true });
      expect(await service.hgetdel('hkey', 'field')).toBeNull();
    });
  });

  // =========================================================
  // hgetallEx
  // =========================================================
  describe('hgetallEx', () => {
    beforeEach(() => service.onModuleInit());

    it('should return {} when eval returns null', async () => {
      clientMock.eval.mockResolvedValue(null);
      expect(await service.hgetallEx('hkey', 60)).toEqual({});
    });

    it('should return {} when eval returns empty array', async () => {
      clientMock.eval.mockResolvedValue([]);
      expect(await service.hgetallEx('hkey', 60)).toEqual({});
    });

    it('should return {} when eval returns non-array', async () => {
      clientMock.eval.mockResolvedValue('not-array');
      expect(await service.hgetallEx('hkey', 60)).toEqual({});
    });

    it('should parse flat array to record', async () => {
      clientMock.eval.mockResolvedValue(['k1', 'v1', 'k2', 'v2']);

      const result = await service.hgetallEx('hkey', 60);

      expect(result).toEqual({ k1: 'v1', k2: 'v2' });
    });

    it('should skip entries with non-string key or value', async () => {
      clientMock.eval.mockResolvedValue(['k1', 'v1', 2, 'v2', 'k3', 3]);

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

    it('should lrange + ltrim when pop=true (default) and return data', async () => {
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
