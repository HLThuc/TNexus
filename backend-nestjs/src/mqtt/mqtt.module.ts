import { AttributesModule } from '@/attributes/attribute.module';
import { DeviceModule } from '@/devices/device.module';
import { TelemetryModule } from '@/telemetry/telemetry.module';
import { Module } from '@nestjs/common';
import { PublishMqttListener } from './listeners/publish.mqtt';
import { MqttAuthController } from './mqtt-auth.controller';
import { MqttService } from './mqtt.service';

@Module({
  imports: [DeviceModule, AttributesModule, TelemetryModule],
  controllers: [MqttAuthController],
  providers: [MqttService, PublishMqttListener],
})
export class MqttModule {}
