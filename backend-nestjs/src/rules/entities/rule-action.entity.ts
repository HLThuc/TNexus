import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from "typeorm";
import { RuleActionTypeEnum } from "../rule.data";
import { Rule } from "./rule.entity";

@Entity('rule_actions')
export class RuleAction {
    @PrimaryGeneratedColumn({ type: 'bigint' })
    id!: string;

    @Column({ name: 'rule_id', type: 'bigint' })
    ruleId!: string;

    @Column({ name: 'action_type', type: 'enum', enum: RuleActionTypeEnum })
    actionType!: RuleActionTypeEnum;

    @Column({ name: 'sub_condition', type: 'jsonb', nullable: true })
    subCondition!: Record<string, any> | null;

    @Column({ name: 'action_config', type: 'jsonb', nullable: true})
    actionConfig!: Record<string, any> | null;

    @Column({ name: 'execution_order', type: 'int2' })
    executionOrder!: number;

    @ManyToOne(() => Rule, (rule) => rule.ruleActions, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'rule_id' })
    rule!: Rule;
}
