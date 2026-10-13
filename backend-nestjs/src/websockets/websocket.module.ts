import { AuthModule } from '@/auth/auth.module';
import { DeviceModule } from '@/devices/device.module';
import { Module } from '@nestjs/common';
import { ClientAttributeGateway } from './gateway/client-attribute.gateway';
import { DeviceEventGateway } from './gateway/device-event.gateway';
import { ServerAttributeGateway } from './gateway/server-attribute.gateway';
import { SharedAttributeGateway } from './gateway/shared-attribute.gateway';
import { TelemetryGateway } from './gateway/telemetry.gateway';
import { DataActionListener } from './listeners/data-action.listener';
import { DeviceEventListener } from './listeners/device-event.listener';
import { RemoveTopicListener } from './listeners/remove-topic.listener';
import { WebsocketService } from './websocket.service';

@Module({
  imports: [AuthModule, DeviceModule],
  exports: [],
  providers: [
    WebsocketService,
    ClientAttributeGateway,
    SharedAttributeGateway,
    ServerAttributeGateway,
    DeviceEventGateway,
    TelemetryGateway,
    DataActionListener,
    DeviceEventListener,
    RemoveTopicListener,
  ],
})
export class WebsocketModule {}
