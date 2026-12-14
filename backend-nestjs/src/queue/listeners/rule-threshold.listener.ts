import { AttributeService } from '@/attributes/attribute.service';
import { RuleActionType } from '@/rules/constants/rule-action.data';
import { RuleThresholdEvent } from '@/rules/events/rule-threshold.event';
import { TelemetryService } from '@/telemetry/telemetry.service';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { RuleQueueService } from '../rule-queues/rule-queue.service';

@Injectable()
export class RuleThresholdListener {
  constructor(
    private readonly ruleQueueServcie: RuleQueueService,
    private readonly telemetryService: TelemetryService,
    private readonly attributeService: AttributeService,
  ) {}

  @OnEvent(RuleThresholdEvent.EVENT)
  async onRuleThreshold(event: RuleThresholdEvent): Promise<void> {
    const { ruleId, totatActionNumber, firstAction } = event;
    await this.ruleQueueServcie.addRuleAction(
      this.telemetryService,
      this.attributeService,
      ruleId,
      0,
      totatActionNumber,
      firstAction as RuleActionType,
    );
  }
}
