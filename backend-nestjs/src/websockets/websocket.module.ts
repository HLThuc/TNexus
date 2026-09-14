import { AuthModule } from '@/auth/auth.module';
import { DeviceModule } from '@/devices/device.module';
import { Module } from '@nestjs/common';
import { TelemetryGateway } from './telemetry/telemetry.gateway';

@Module({
  imports: [AuthModule, DeviceModule],
  exports: [],
  providers: [TelemetryGateway],
})
export class WebsocketModule {}
