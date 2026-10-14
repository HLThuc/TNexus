import { AttributesModule } from '@/attributes/attribute.module';
import { DeviceModule } from '@/devices/device.module';
import { RateLimitModule } from '@/rate-limit/rate-limit.module';
import { RpcModule } from '@/rpc/rpc.module';
import { TelemetryModule } from '@/telemetry/telemetry.module';
import { Module } from '@nestjs/common';
import { DeviceStatusListener } from './listeners/device-status.listener';
import { PublishMqttListener } from './listeners/publish.listener';
import { SendRpcListener } from './listeners/send-rpc.listener';
import { MqttController } from './mqtt.controller';
import { MqttService } from './mqtt.service';

@Module({
  imports: [DeviceModule, AttributesModule, TelemetryModule, RpcModule, RateLimitModule],
  controllers: [MqttController],
  providers: [MqttService, PublishMqttListener, SendRpcListener, DeviceStatusListener],
})
export class MqttModule {}
