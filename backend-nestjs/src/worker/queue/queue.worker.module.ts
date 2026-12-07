import { EventModule } from '@/events/event.module';
import { RedisModule } from '@/redis/redis.module';
import { RpcPersistent } from '@/rpc/entities/rpc-persistent.entity';
import { RuleQueueSharedModule } from '@/shared/rule-queue/rule-queue.shared.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DeviceWorkerModule } from '../devices/device.worker.module';
import { RpcWorkerModule } from '../rpc/rpc.worker.module';
import { RuleWorkerModule } from '../rules/rule.worker.module';
import { CommonQueueWorker } from './common/common-queue.worker';
import { CommonQueueService } from './common/common.queue.service';
import { CommonJobListener } from './listeners/common-job.listener';
import { RuleQueueWorker } from './rule-queues/rule-queue.worker';
@Module({
  imports: [
    DeviceWorkerModule,
    TypeOrmModule.forFeature([RpcPersistent]),
    RpcWorkerModule,
    EventModule,
    RuleWorkerModule,
    RuleQueueSharedModule,
    RedisModule,
  ],
  controllers: [],
  providers: [CommonQueueService, CommonQueueWorker, CommonJobListener, RuleQueueWorker],
})
export class QueueWorkerModule {}
