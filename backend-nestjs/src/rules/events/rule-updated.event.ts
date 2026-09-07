import { Rule } from '../entities/rule.entity';

export class RuleUpdatedEvent {
  constructor(public readonly rule: Rule) {}

  public static readonly EVENT = 'rule.updated';
}
