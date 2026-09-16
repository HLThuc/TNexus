import { AttributesModule } from '@/attributes/attribute.module';
import { DeviceModule } from '@/devices/device.module';
import { RpcModule } from '@/rpc/rpc.module';
import { TelemetryModule } from '@/telemetry/telemetry.module';
import { Module } from '@nestjs/common';
import { PublishMqttListener } from './listeners/publish.listener';
import { SendRpcListener } from './listeners/send-rpc.listener';
import { MqttAuthController } from './mqtt-auth.controller';
import { MqttService } from './mqtt.service';

@Module({
  imports: [DeviceModule, AttributesModule, TelemetryModule, RpcModule],
  controllers: [MqttAuthController],
  providers: [MqttService, PublishMqttListener, SendRpcListener],
})
export class MqttModule {}
