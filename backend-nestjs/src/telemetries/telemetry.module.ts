import { Module } from '@nestjs/common';
import { Telemetry } from './entities/telemetry.entity';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TelemetryController } from './telemetry.controller';
import { TelemetryService } from './telemetry.service';

@Module({
    imports: [TypeOrmModule.forFeature([Telemetry])],
    exports: [Telemetry, TelemetryService],
    controllers: [TelemetryController],
    providers: [Telemetry, TelemetryService],
})
export class TelemetryModule {}
