import { AttributesModule } from '@/attributes/attribute.module';
import { RedisModule } from '@/redis/redis.module';
import { RulesModule } from '@/rules/rule.module';
import { TelemetryModule } from '@/telemetry/telemetry.module';
import { Module } from '@nestjs/common';
import { RuleQueueSharedService } from './rule-queue.shared.service';

@Module({
  imports: [RulesModule, AttributesModule, TelemetryModule, RedisModule],
  exports: [RuleQueueSharedService],
  providers: [RuleQueueSharedService],
})
export class RuleQueueSharedModule {}
