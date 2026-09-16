import { AuthModule } from '@/auth/auth.module';
import { DeviceModule } from '@/devices/device.module';
import { Module } from '@nestjs/common';
import { TelemetryActionListener } from './listeners/telemetry-action.listener';
import { TelemetryGateway } from './telemetry/telemetry.gateway';

@Module({
  imports: [AuthModule, DeviceModule],
  exports: [],
  providers: [TelemetryGateway, TelemetryActionListener],
})
export class WebsocketModule {}
