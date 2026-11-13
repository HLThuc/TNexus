import { AttributesModule } from '@/attributes/attribute.module';
import { DeviceModule } from '@/devices/device.module';
import { RateLimitModule } from '@/rate-limit/rate-limit.module';
import { RpcModule } from '@/rpc/rpc.module';
import { TelemetryModule } from '@/telemetry/telemetry.module';
import { Module } from '@nestjs/common';
import { PublishMqttListener } from './listeners/publish.listener';
import { MqttService } from './mqtt.service';

@Module({
  imports: [DeviceModule, AttributesModule, TelemetryModule, RpcModule, RateLimitModule, AttributesModule],
  controllers: [],
  providers: [MqttService, PublishMqttListener],
})
export class MqttModule {}
