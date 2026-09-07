import { Rule } from '../entities/rule.entity';

export class RuleDeleteEvent {
  constructor(public readonly rule: Rule) {}

  public static readonly EVENT = 'rule.deleted';
}
