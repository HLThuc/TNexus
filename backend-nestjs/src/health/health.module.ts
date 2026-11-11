import { Module } from '@nestjs/common';
import { HealthCheck } from './health.controller';

@Module({
  controllers: [HealthCheck],
})
export class HealthModule {}
