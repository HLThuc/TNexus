import { EmailQueueService } from '@/queue/email-queues/email-queue.service';
import { RuleCreateListener } from '@/queue/listeners/rule-create.listener';
import { RuleDeleteListener } from '@/queue/listeners/rule-delete.listener';
import { SendEmailListener } from '@/queue/listeners/send-email.listener';
import { RuleQueueService } from '@/queue/rule-queues/rule-queue.service';
import { RedisModule } from '@/redis/redis.module';
import { RpcPersistent } from '@/rpc/entities/rpc-persistent.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttributeWorkerModule } from '../attributes/attribute.worker.module';
import { DeviceWorkerModule } from '../devices/device.worker.module';
import { EmailService } from '../email/email.service';
import { EventWorkerModule } from '../events/event.worker.module';
import { RpcWorkerModule } from '../rpc/rpc.worker.module';
import { RuleWorkerModule } from '../rules/rule.worker.module';
import { TelemetryWorkerModule } from '../telemetry/telemetry.worker.module';
import { CommonQueueWorker } from './common/common-queue.worker';
import { CommonQueueService } from './common/common.queue.service';
import { EmailQueueWorker } from './email-queues/email-queue.worker';
import { CommonJobListener } from './listeners/common-job.listener';
import { RuleQueueWorker } from './rule-queues/rule-queue.worker';
@Module({
  imports: [
    DeviceWorkerModule,
    TypeOrmModule.forFeature([RpcPersistent]),
    RpcWorkerModule,
    EventWorkerModule,
    RuleWorkerModule,
    RedisModule,
    TelemetryWorkerModule,
    AttributeWorkerModule,
  ],
  controllers: [],
  providers: [
    CommonQueueService,
    CommonQueueWorker,
    CommonJobListener,
    RuleQueueWorker,
    EmailQueueService,
    EmailQueueWorker,
    EmailService,
    SendEmailListener,
    RuleQueueService,
    RuleCreateListener,
    RuleDeleteListener,
  ],
})
export class QueueWorkerModule {}
