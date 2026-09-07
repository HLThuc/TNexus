import { RuleType } from '@/rules/constants/rule.data';
import { RuleCreatedEvent } from '@/rules/events/rule-created.event';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { RuleQueueService } from '../rule-queues/rule-queue.service';

@Injectable()
export class RuleCreateListener {
  constructor(private readonly ruleQueueService: RuleQueueService) {}

  @OnEvent(RuleCreatedEvent.EVENT)
  async ruleCreatedEvent(event: RuleCreatedEvent): Promise<void> {
    const rule = event.rule;
    if (rule.isActive) {
      await this.ruleQueueService.addRule(rule.id, rule as RuleType);
    }
  }
}
