import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";
import { RuleTypeEnum } from "../rule.data";
import { Device } from "@/devices/entities/device.entity";
import { RuleAction } from "./rule-action.entity";

@Entity('rules')
export class Rule {
    @PrimaryGeneratedColumn({ type: 'bigint' })
    id!: string;

    @Column({ name: 'device_id', type: 'bigint' })
    deviceId!: string;

    @Column({ type: 'text' })
    name!: string;

    @Column({ name: 'is_active', type: 'boolean' })
    isActive!: boolean;

    @Column({ type: 'enum', enum: RuleTypeEnum })
    type!: RuleTypeEnum;

    @Column({ type: 'jsonb' })
    condition!: Record<string, any>;

    @Column({ name: 'max_interval', type: 'int' })
    maxInterval!: number;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt!: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt!: Date;

    @ManyToOne(() => Device, (device) => device.rules, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'device_id' })
    device!: Device;

    @OneToMany(() => RuleAction, (ruleAction) => ruleAction.rule)
    ruleActions!: RuleAction[];
}
