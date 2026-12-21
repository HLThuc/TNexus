import { RedisChannel } from '@/shared/utils/redis-key.util';
import Redis from 'ioredis';

export function createRedisClient(): Redis {
  const port = Number(process.env.REDIS_PORT ?? 6379);
  const password = process.env.REDIS_PASSWORD;
  const host = 'localhost';

  if (!password) {
    throw new Error('REDIS_PASSWORD is not set');
  }

  const client = new Redis({
    host,
    port,
    password,
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 200, 2000),
  });

  client.on('error', (err) => console.error('[redis]', err.message));
  return client;
}

export async function withRedis<T>(fn: (client: Redis) => Promise<T>): Promise<T> {
  const client = createRedisClient();
  try {
    return await fn(client);
  } finally {
    await client.quit();
  }
}

export async function flushRedisAndLocalCache(redis: Redis): Promise<void> {
  await redis.flushdb();
  await redis.publish(RedisChannel.CLEAR_LOCAL_CACHE, 'clear');
}
