import { ConfigService } from '@nestjs/config';
import { ConnectionOptions } from 'bullmq';
import { RedisOptions } from 'ioredis';

// Configuration for a native Redis client (ioredis)
export const getRedisConfig = (configService: ConfigService): RedisOptions => ({
  host: configService.get<string>('REDIS_HOST', 'localhost'),
  port: configService.get<number>('REDIS_PORT', 6379),
  password: configService.get<string>('REDIS_PASSWORD'),
});

// Custom configuration for BullMQ (Queue / Worker)
export const getBullMQConfig = (
  configService: ConfigService,
): ConnectionOptions =>
  ({
    ...getRedisConfig(configService),
    maxRetriesPerRequest: null,
  }) as ConnectionOptions;
