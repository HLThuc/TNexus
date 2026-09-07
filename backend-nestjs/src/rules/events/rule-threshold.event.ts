import { RuleAction } from '../entities/rule-action.entity';

export class RuleThresholdEvent {
  constructor(
    public readonly ruleId: string,
    public readonly totatActionNumber: number,
    public readonly firstAction: RuleAction,
  ) {}

  public static readonly EVENT = 'rule.triggered';
}
