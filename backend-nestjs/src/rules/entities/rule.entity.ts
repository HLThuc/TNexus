import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";
import { Device } from "@/devices/entities/device.entity";
import { RuleAction } from "./rule-action.entity";
import { User } from "@/users/entities/user.entity";

@Entity('rules')
export class Rule {
    @PrimaryGeneratedColumn({ type: 'bigint' })
    id!: string;

    @Column({ name: 'user_id', type: 'bigint' })
    userId!: string;

    @Column({ type: 'text' })
    name!: string;

    @Column({ name: 'is_active', type: 'boolean' })
    isActive!: boolean;

    @Column({ type: 'jsonb' })
    condition!: Record<string, any>;

    @Column({ name: 'max_interval', type: 'int' })
    maxInterval!: number;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt!: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt!: Date;

    @ManyToOne(() => User, (user) => user.rules, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'user_id' })
    user!: Device;

    @OneToMany(() => RuleAction, (ruleAction) => ruleAction.rule)
    ruleActions!: RuleAction[];
}
