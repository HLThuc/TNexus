import { RateLimitModule } from '@/rate-limit/rate-limit.module';
import { Module } from '@nestjs/common';
import { DeviceWorkerModule } from '../devices/device.worker.module';
import { MqttWorkerController } from './mqtt.worker.controller';
@Module({
  imports: [RateLimitModule, DeviceWorkerModule],
  controllers: [MqttWorkerController],
  providers: [],
})
export class MqttWorkerModule {}
