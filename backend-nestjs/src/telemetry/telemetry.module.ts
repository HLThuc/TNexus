import { DeviceModule } from '@/devices/device.module';
import { RedisModule } from '@/redis/redis.module';
import { RulesModule } from '@/rules/rule.module';
import { UserModule } from '@/users/user.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DeviceLatestMetricCacheService } from './device-latest-metric-cache.service';
import { DeviceLatestMetric } from './entities/device-latest-metric.entity';
import { Telemetry } from './entities/telemetry.entity';
import { TelemetryBatchService } from './telemetry-batch.service';
import { TelemetryTransportController } from './telemetry-transport.controller';
import { TelemetryTransportService } from './telemetry-transport.service';
import { TelemetryController } from './telemetry.controller';
import { TelemetryInternalController } from './telemetry.internal.controller';
import { TelemetryService } from './telemetry.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Telemetry, DeviceLatestMetric]),
    DeviceModule,
    RedisModule,
    UserModule,
    RulesModule,
  ],
  exports: [Telemetry, TelemetryService],
  controllers: [TelemetryController, TelemetryTransportController, TelemetryInternalController],
  providers: [
    Telemetry,
    TelemetryService,
    TelemetryBatchService,
    DeviceLatestMetricCacheService,
    TelemetryTransportService,
  ],
})
export class TelemetryModule {}
