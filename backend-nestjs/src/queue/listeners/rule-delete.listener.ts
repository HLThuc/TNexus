import { RuleType } from '@/rules/constants/rule.data';
import { RuleDeletedEvent } from '@/rules/events/rule-deleted.event';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { RuleQueueService } from '../rule-queues/rule-queue.service';

@Injectable()
export class RuleDeleteListener {
  constructor(private readonly ruleQueueService: RuleQueueService) {}

  @OnEvent(RuleDeletedEvent.EVENT)
  async RuleDeletedEvent(event: RuleDeletedEvent): Promise<void> {
    const rule = event.rule;
    await this.ruleQueueService.removeRule(rule.id, rule as RuleType);
  }
}
