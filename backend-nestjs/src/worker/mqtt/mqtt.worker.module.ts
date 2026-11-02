import { RateLimitModule } from '@/rate-limit/rate-limit.module';
import { Module } from '@nestjs/common';
import { DeviceWorkerModule } from '../devices/device.worker.module';
import { RpcWorkerModule } from '../rpc/rpc.worker.module';
import { DeviceStatusWorkerListener } from './listeners/device-status.worker.listener';
import { SendRpcWorkerListener } from './listeners/send-rpc.worker.listener';
import { MqttWorkerController } from './mqtt.worker.controller';
import { MqttWorkerService } from './mqtt.worker.service';
@Module({
  imports: [RateLimitModule, DeviceWorkerModule, RpcWorkerModule],
  controllers: [MqttWorkerController],
  providers: [MqttWorkerService, DeviceStatusWorkerListener, SendRpcWorkerListener],
})
export class MqttWorkerModule {}
