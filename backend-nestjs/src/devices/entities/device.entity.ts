import { User } from "@/users/entities/user.entity";
import { Column, CreateDateColumn, Entity, ForeignKey, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";
import { DeviceStatusEnum } from "../device.data";
import { Telemetry } from "@/telemetries/entities/telemetry.entity";

@Entity('devices')
export class Device {
    @PrimaryGeneratedColumn({ type: 'bigint'})
    id!: number;

    @Column({ type: 'bigint' })
    user_id!: number

    @Column()
    name!: string;

    @Column({ unique: true })
    token!: string;

    @Column({ type: 'enum', enum: DeviceStatusEnum, default: DeviceStatusEnum.OFFLINE })
    status!: DeviceStatusEnum;

    @CreateDateColumn()
    created_at!: Date;

    @UpdateDateColumn()
    updated_at!: Date;

    @ManyToOne(() => User, (user) => user.devices, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'user_id' })
    user!: User;

    @OneToMany(() => Telemetry, (telemetry) => telemetry.device)
    telemetries!: Telemetry[];
}