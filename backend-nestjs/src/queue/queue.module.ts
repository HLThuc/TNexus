import { AttributesModule } from '@/attributes/attribute.module';
import { EmailModule } from '@/email/email.module';
import { RedisModule } from '@/redis/redis.module';
import { RulesModule } from '@/rules/rule.module';
import { TelemetryModule } from '@/telemetry/telemetry.module';
import { Module } from '@nestjs/common';
import { RuleQueueService } from './rule-queues/rule-queue.service';
import { RuleQueueWorker } from './rule-queues/rule-queue.worker';

@Module({
  imports: [
    RulesModule,
    AttributesModule,
    TelemetryModule,
    RedisModule,
    EmailModule,
  ],
  exports: [RuleQueueService],
  providers: [RuleQueueService, RuleQueueWorker],
})
export class QueueModule {}
