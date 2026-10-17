import { AttributesModule } from '@/attributes/attribute.module';
import { DeviceModule } from '@/devices/device.module';
import { EmailModule } from '@/email/email.module';
import { RedisModule } from '@/redis/redis.module';
import { RpcModule } from '@/rpc/rpc.module';
import { RulesModule } from '@/rules/rule.module';
import { TelemetryModule } from '@/telemetry/telemetry.module';
import { Module } from '@nestjs/common';
import { EmailQueueService } from './email-queues/email-queue.service';
import { EmailQueueWorker } from './email-queues/email-queue.worker';
import { RuleCreateListener } from './listeners/rule-create.listener';
import { RuleDeleteListener } from './listeners/rule-delete.listener';
import { RuleThresholdListener } from './listeners/rule-threshold.listener';
import { RuleUpdateListener } from './listeners/rule-update.listener';
import { SendEmailListener } from './listeners/send-email.listener';
import { RuleQueueService } from './rule-queues/rule-queue.service';
import { RuleQueueWorker } from './rule-queues/rule-queue.worker';

@Module({
  imports: [RulesModule, AttributesModule, TelemetryModule, RedisModule, EmailModule, DeviceModule, RpcModule],
  exports: [RuleQueueService, EmailQueueService],
  providers: [
    RuleQueueService,
    RuleQueueWorker,
    RuleCreateListener,
    RuleDeleteListener,
    RuleThresholdListener,
    RuleUpdateListener,
    EmailQueueService,
    EmailQueueWorker,
    SendEmailListener,
  ],
})
export class QueueModule {}
