import { RuleType } from '@/rules/constants/rule.data';
import { RuleUpdatedEvent } from '@/rules/events/rule-updated.event';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { RuleQueueService } from '../rule-queues/rule-queue.service';

@Injectable()
export class RuleUpdateListener {
  constructor(private readonly ruleQueueService: RuleQueueService) {}

  @OnEvent(RuleUpdatedEvent.EVENT)
  async ruleUpdatedEvent(event: RuleUpdatedEvent): Promise<void> {
    const rule = event.rule;
    await this.ruleQueueService.removeRule(rule.id, rule as RuleType);
    if (rule.isActive) {
      await this.ruleQueueService.addRule(rule.id, rule as RuleType);
    }
  }
}
