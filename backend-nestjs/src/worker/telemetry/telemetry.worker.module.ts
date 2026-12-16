import { RedisModule } from '@/redis/redis.module';
import { DeviceLatestMetricCacheService } from '@/telemetry/device-latest-metric-cache.service';
import { DeviceLatestMetric } from '@/telemetry/entities/device-latest-metric.entity';
import { Telemetry } from '@/telemetry/entities/telemetry.entity';
import { TelemetryBatchService } from '@/telemetry/telemetry-batch.service';
import { TelemetryService } from '@/telemetry/telemetry.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DeviceWorkerModule } from '../devices/device.worker.module';
import { RuleWorkerModule } from '../rules/rule.worker.module';
import { TelemetryWorkerService } from './telemetry.worker.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Telemetry, DeviceLatestMetric]),
    DeviceWorkerModule,
    RuleWorkerModule,
    RedisModule,
  ],
  exports: [TelemetryService],
  providers: [TelemetryService, TelemetryBatchService, DeviceLatestMetricCacheService, TelemetryWorkerService],
})
export class TelemetryWorkerModule {}
