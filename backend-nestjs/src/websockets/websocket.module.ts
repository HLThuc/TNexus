import { AuthModule } from '@/auth/auth.module';
import { DeviceModule } from '@/devices/device.module';
import { Module } from '@nestjs/common';
import { ClientAttributeGateway } from './gateway/client-attribute.gateway';
import { ServerAttributeGateway } from './gateway/server-attribute.gateway';
import { SharedAttributeGateway } from './gateway/shared-attribute.gateway';
import { TelemetryGateway } from './gateway/telemetry.gateway';
import { DataActionListener } from './listeners/data-action.listener';
import { WebsocketService } from './websocket.service';

@Module({
  imports: [AuthModule, DeviceModule],
  exports: [],
  providers: [
    WebsocketService,
    ClientAttributeGateway,
    SharedAttributeGateway,
    ServerAttributeGateway,
    TelemetryGateway,
    DataActionListener,
  ],
})
export class WebsocketModule {}
