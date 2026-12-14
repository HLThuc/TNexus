import { AttributesModule } from '@/attributes/attribute.module';
import { RedisModule } from '@/redis/redis.module';
import { RulesModule } from '@/rules/rule.module';
import { TelemetryModule } from '@/telemetry/telemetry.module';
import { Module } from '@nestjs/common';
import { EmailQueueService } from './email-queues/email-queue.service';
import { RuleCreateListener } from './listeners/rule-create.listener';
import { RuleDeleteListener } from './listeners/rule-delete.listener';
import { RuleThresholdListener } from './listeners/rule-threshold.listener';
import { RuleUpdateListener } from './listeners/rule-update.listener';
import { SendEmailListener } from './listeners/send-email.listener';
import { RuleQueueService } from './rule-queues/rule-queue.service';

@Module({
  imports: [RulesModule, RedisModule, TelemetryModule, AttributesModule],
  exports: [RuleQueueService],
  providers: [
    RuleQueueService,
    RuleCreateListener,
    RuleDeleteListener,
    RuleThresholdListener,
    RuleUpdateListener,
    EmailQueueService,
    SendEmailListener,
  ],
})
export class QueueModule {}
