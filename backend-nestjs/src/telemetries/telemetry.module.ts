import { Module } from '@nestjs/common';
import { Telemetry } from './entities/telemetry.entity';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TelemetryController } from './telemetry.controller';
import { TelemetryService } from './telemetry.service';
import { DeviceModule } from '@/devices/device.module';
import { DeviceLatestMetric } from './entities/device-latest-metric.entity';

@Module({
    imports: [
        TypeOrmModule.forFeature([Telemetry, DeviceLatestMetric]),
        DeviceModule,
    ],
    exports: [Telemetry, TelemetryService],
    controllers: [TelemetryController],
    providers: [Telemetry, TelemetryService],
})
export class TelemetryModule {}
