import { Device } from "@/devices/entities/device.entity";
import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from "typeorm";


@Entity('telemetries')
export class Telemetry {
    @PrimaryGeneratedColumn({ type: 'bigint' })
    id!: number;

    @Column({ type: 'bigint' })
    device_id!: number;

    @CreateDateColumn()
    createdAt!: Date;

    @ManyToOne(() => Device, (device) => device.telemetries, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'device_id' })
    device!: Device[];
}
