import { User } from "@/users/entities/user.entity";
import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";
import { DeviceStatusEnum } from "../device.data";
import { Telemetry } from "@/telemetries/entities/telemetry.entity";
import { DeviceLatestMetric } from "@/telemetries/entities/device-latest-metric.entity";
import { Attribute } from "@/attributes/entities/attribute.entity";
import { Rule } from "@/rules/entities/rule.entity";

@Entity('devices')
export class Device {
    @PrimaryGeneratedColumn({ type: 'bigint'})
    id!: string;

    @Column({ name: 'user_id', type: 'bigint' })
    userId!: string

    @Column()
    name!: string;

    @Column({ unique: true })
    token!: string;

    @Column({ type: 'enum', enum: DeviceStatusEnum, default: DeviceStatusEnum.OFFLINE })
    status!: DeviceStatusEnum;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt!: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt!: Date;

    @ManyToOne(() => User, (user) => user.devices, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'user_id' })
    user!: User;

    @OneToMany(() => DeviceLatestMetric, (deviceLatestMetric) => deviceLatestMetric.device)
    device_latest_metrics!: DeviceLatestMetric[]; 

    @OneToMany(() => Attribute, (attribute) => attribute.device)
    attributes!: Attribute[];

    @OneToMany(() => Rule, (rule) => rule.device)
    rules!: Rule[];
}
