import { RateLimitModule } from '@/rate-limit/rate-limit.module';
import { RedisModule } from '@/redis/redis.module';
import { Module } from '@nestjs/common';
import { AttributeWorkerModule } from '../attributes/attribute.worker.module';
import { DeviceWorkerModule } from '../devices/device.worker.module';
import { RpcWorkerModule } from '../rpc/rpc.worker.module';
import { publishMqttWorkerListener } from './listeners/publish.worker.listener';
import { MqttWorkerController } from './mqtt.worker.controller';
import { MqttWorkerService } from './mqtt.worker.service';
@Module({
  imports: [RateLimitModule, DeviceWorkerModule, RpcWorkerModule, AttributeWorkerModule, RedisModule],
  controllers: [MqttWorkerController],
  providers: [MqttWorkerService, publishMqttWorkerListener],
})
export class MqttWorkerModule {}
