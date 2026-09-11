import { AttributesModule } from '@/attributes/attribute.module';
import { EmailModule } from '@/email/email.module';
import { RedisModule } from '@/redis/redis.module';
import { RulesModule } from '@/rules/rule.module';
import { TelemetryModule } from '@/telemetry/telemetry.module';
import { Module } from '@nestjs/common';
import { RuleCreateListener } from './listeners/rule-create.listener';
import { RuleDeleteListener } from './listeners/rule-delete.listener';
import { RuleThresholdListener } from './listeners/rule-threshold.listener';
import { RuleUpdateListener } from './listeners/rule-update.listener';
import { RuleQueueService } from './rule-queues/rule-queue.service';
import { RuleQueueWorker } from './rule-queues/rule-queue.worker';

@Module({
  imports: [RulesModule, AttributesModule, TelemetryModule, RedisModule, EmailModule],
  exports: [RuleQueueService],
  providers: [
    RuleQueueService,
    RuleQueueWorker,
    RuleCreateListener,
    RuleDeleteListener,
    RuleThresholdListener,
    RuleUpdateListener,
  ],
})
export class QueueModule {}
