import { Rule } from '../entities/rule.entity';

export class RuleDeletedEvent {
  constructor(public readonly rule: Rule) {}

  public static readonly EVENT = 'rule.deleted';
}
