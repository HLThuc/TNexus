import { ConnectionOptions } from 'bullmq';
import * as dotenv from 'dotenv';
import Redis, { RedisOptions } from 'ioredis';

dotenv.config();

// Configuration for a native Redis client (ioredis)
export const getRedisConfig = (): RedisOptions => ({
  host: process.env.REDIS_HOST ?? 'localhost',
  port: parseInt(process.env.REDIS_PORT ?? '6379', 10),
  password: process.env.REDIS_PASSWORD || undefined,
});

// Custom configuration for BullMQ (Queue / Worker)
export const getBullMQConfig = (): ConnectionOptions =>
  ({
    ...getRedisConfig(),
    maxRetriesPerRequest: null,
  }) as ConnectionOptions;

export const bullMqRedisClient = new Redis({
  ...getRedisConfig(),
  maxRetriesPerRequest: null,
});
