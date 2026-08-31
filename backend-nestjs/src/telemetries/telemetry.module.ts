import { Module } from '@nestjs/common';
import { Telemetry } from './entities/telemetry.entity';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TelemetryController } from './telemetry.controller';
import { TelemetryService } from './telemetry.service';
import { DeviceModule } from '@/devices/device.module';
import { DeviceLatestMetric } from './entities/device-latest-metric.entity';
import { RedisModule } from '@/redis/redis.module';
import { TelemetryBatchService } from './telemetry-batch.service';
import { UserModule } from '@/users/user.module';

@Module({
    imports: [
        TypeOrmModule.forFeature([Telemetry, DeviceLatestMetric]),
        DeviceModule,
        RedisModule,
        UserModule,
    ],
    exports: [
        Telemetry,
        TelemetryService,
    ],
    controllers: [TelemetryController],
    providers: [
        Telemetry,
        TelemetryService,
        TelemetryBatchService,
    ],
})
export class TelemetryModule {}
