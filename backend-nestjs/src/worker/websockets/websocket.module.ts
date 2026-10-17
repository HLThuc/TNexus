import { RedisModule } from '@/redis/redis.module';
import { Module } from '@nestjs/common';
import { AuthWorkerModule } from '../auth/auth.worker.module';
import { DeviceWorkerModule } from '../devices/device.worker.module';
import { ClientAttributeGateway } from './gateway/client-attribute.gateway';
import { DeviceEventGateway } from './gateway/device-event.gateway';
import { ServerAttributeGateway } from './gateway/server-attribute.gateway';
import { SharedAttributeGateway } from './gateway/shared-attribute.gateway';
import { TelemetryGateway } from './gateway/telemetry.gateway';
import { WebsocketService } from './websocket.service';

@Module({
  imports: [AuthWorkerModule, DeviceWorkerModule, RedisModule],
  exports: [],
  providers: [
    WebsocketService,
    ClientAttributeGateway,
    SharedAttributeGateway,
    ServerAttributeGateway,
    DeviceEventGateway,
    TelemetryGateway,
  ],
})
export class WebsocketModule {}
