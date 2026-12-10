import { RedisModule } from '@/redis/redis.module';
import { Module } from '@nestjs/common';
import { HealthCheck } from './health.controller';

@Module({
  imports: [RedisModule],
  controllers: [HealthCheck],
})
export class HealthModule {}
