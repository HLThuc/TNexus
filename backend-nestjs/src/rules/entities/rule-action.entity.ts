import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { RuleActionTypeEnum } from '../constants/rule.data';
import { Rule } from './rule.entity';

@Entity('rule_actions')
export class RuleAction {
  @PrimaryColumn({ name: 'rule_id', type: 'bigint' })
  ruleId!: string;

  @PrimaryColumn({ name: 'execution_order', type: 'int2' })
  executionOrder!: number;

  @Column({ name: 'action_type', type: 'enum', enum: RuleActionTypeEnum })
  actionType!: RuleActionTypeEnum;

  @Column({ name: 'sub_condition', type: 'jsonb', nullable: true })
  subCondition!: Record<string, any> | null;

  @Column({ name: 'action_config', type: 'jsonb', nullable: true })
  actionConfig!: Record<string, any> | null;

  @ManyToOne(() => Rule, (rule) => rule.ruleActions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'rule_id' })
  rule?: Rule;
}
