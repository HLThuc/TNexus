import { Device } from '@/devices/entities/device.entity';
import { User } from '@/users/entities/user.entity';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { RuleCondition } from '../dto/rule.dto';
import { RuleAction } from './rule-action.entity';

@Entity('rules')
export class Rule {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'user_id', type: 'bigint' })
  @Index()
  userId!: string;

  @Column({ length: 64 })
  name!: string;

  @Column({ name: 'is_active', type: 'boolean' })
  isActive!: boolean;

  @Column({ type: 'jsonb' })
  condition!: RuleCondition;

  @Column({ name: 'min_interval', type: 'int', comment: 'unit: second' })
  minInterval!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz', nullable: true })
  updatedAt!: Date;

  @ManyToOne(() => User, (user) => user.rules, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: Device;

  @OneToMany(() => RuleAction, (ruleAction) => ruleAction.rule)
  ruleActions?: RuleAction[];
}
