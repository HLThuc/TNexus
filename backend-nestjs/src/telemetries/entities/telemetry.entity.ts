import { Device } from "@/devices/entities/device.entity";
import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryColumn, PrimaryGeneratedColumn } from "typeorm";


@Entity('telemetries')
export class Telemetry {
    @PrimaryColumn({ type: 'timestamptz' })
    timestamp!: Date;

    @PrimaryColumn({ type: 'bigint' })
    device_id!: number;

    @PrimaryColumn()
    metric_name!: string;

    @Column({ type: 'bigint', nullable: true })
    val_int?: number;

    @Column({ type: 'double precision', nullable: true })
    val_double?: number;

    @Column({ type: 'text', nullable: true })
    val_string?: string;

    @Column({ type: 'boolean', nullable: true })
    val_boolean?: string;

    @Column({ type: 'jsonb', nullable: true })
    val_json?: string;

    @ManyToOne(() => Device, (device) => device.telemetries, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'device_id' })
    device!: Device[];
}
