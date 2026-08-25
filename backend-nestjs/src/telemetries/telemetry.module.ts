import { Module } from '@nestjs/common';
import { Telemetry } from './entities/telemetry.entity';

@Module({
    exports: [Telemetry],
    providers: [Telemetry],
})
export class TelemetryModule {}
