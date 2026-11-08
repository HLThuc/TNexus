import { RateLimitModule } from '@/rate-limit/rate-limit.module';
import { Module } from '@nestjs/common';
import { DeviceWorkerModule } from '../devices/device.worker.module';
import { RpcWorkerModule } from '../rpc/rpc.worker.module';
import { publishMqttWorkerListener } from './listeners/publish.worker.listener';
import { MqttWorkerController } from './mqtt.worker.controller';
import { MqttWorkerService } from './mqtt.worker.service';
@Module({
  imports: [RateLimitModule, DeviceWorkerModule, RpcWorkerModule],
  controllers: [MqttWorkerController],
  providers: [MqttWorkerService, publishMqttWorkerListener],
})
export class MqttWorkerModule {}
