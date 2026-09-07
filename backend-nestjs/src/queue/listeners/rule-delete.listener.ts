import { RuleDeleteEvent } from '@/rules/events/rule-delete.event';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { RuleQueueService } from '../rule-queues/rule-queue.service';

@Injectable()
export class RuleDeleteListener {
  constructor(private ruleQueueService: RuleQueueService) {}

  @OnEvent(RuleDeleteEvent.EVENT)
  async ruleDeleteEvent(event: RuleDeleteEvent): Promise<void> {
    const rule = event.rule;
    await this.ruleQueueService.removeRule(rule.id, rule);
  }
}
