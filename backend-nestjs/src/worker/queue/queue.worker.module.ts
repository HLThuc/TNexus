import { EventModule } from '@/events/event.module';
import { RpcPersistent } from '@/rpc/entities/rpc-persistent.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DeviceWorkerModule } from '../devices/device.worker.module';
import { RpcWorkerModule } from '../rpc/rpc.worker.module';
import { CommonQueueWorker } from './common/common-queue.worker';
import { CommonQueueService } from './common/common.queue.service';
import { CommonJobListener } from './listeners/common-job.listener';
@Module({
  imports: [DeviceWorkerModule, TypeOrmModule.forFeature([RpcPersistent]), RpcWorkerModule, EventModule],
  controllers: [],
  providers: [CommonQueueService, CommonQueueWorker, CommonJobListener],
})
export class QueueWorkerModule {}
