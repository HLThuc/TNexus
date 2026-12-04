export type RedisServiceMock = {
  get: jest.Mock<Promise<string | null>, [string]>;
  set: jest.Mock<Promise<unknown>, [string, string, ...unknown[]]>;
  del: jest.Mock<Promise<unknown>, [string]>;
  hgetex: jest.Mock<Promise<unknown>, [string, string, number]>;
  hsetex: jest.Mock<Promise<unknown>, [string, string, number, Record<string, unknown>]>;
  hgetallEx: jest.Mock<Promise<Record<string, unknown>>, [string, number]>;
  redisClient: {
    hdel: jest.Mock<Promise<unknown>, [string, ...string[]]>;
    eval: jest.Mock<Promise<unknown>, [string, number, ...unknown[]]>;
    hset: jest.Mock<Promise<unknown>, [string, Record<string, unknown>]>;
    hgetall: jest.Mock<Promise<Record<string, unknown>>, [string]>;
    expiretime: jest.Mock<Promise<number>, [string]>;
    pipeline: jest.Mock<RedisPipelineMock, []>;
  };
  publish: jest.Mock<Promise<unknown>, [string, string]>;
};

export type RedisPipelineMock = {
  del: jest.Mock<RedisPipelineMock, [string]>;
  hset: jest.Mock<RedisPipelineMock, [string, Record<string, unknown>]>;
  hexpire: jest.Mock<RedisPipelineMock, [string, number, string, ...unknown[]]>;
  expire: jest.Mock<RedisPipelineMock, [string, number]>;
  setex: jest.Mock<RedisPipelineMock, [string, number, string]>;
  lrange: jest.Mock<RedisPipelineMock, [string, number, number]>;
  ltrim: jest.Mock<RedisPipelineMock, [string, number, number]>;
  exec: jest.Mock<Promise<unknown[]>, []>;
};
