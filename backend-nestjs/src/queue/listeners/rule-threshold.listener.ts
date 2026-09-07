import { RuleActionType } from '@/rules/constants/rule-action.data';
import { RuleThresholdEvent } from '@/rules/events/rule-threshold.event';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { RuleQueueService } from '../rule-queues/rule-queue.service';

@Injectable()
export class RuleEventListener {
  constructor(private readonly ruleQueueServcie: RuleQueueService) {}

  @OnEvent(RuleThresholdEvent.EVENT)
  async onRuleThreshold(event: RuleThresholdEvent): Promise<void> {
    const { ruleId, totatActionNumber, firstAction } = event;
    await this.ruleQueueServcie.addRuleAction(
      ruleId,
      1,
      totatActionNumber,
      firstAction as RuleActionType,
    );
  }
}
