import { Device } from "@/devices/entities/device.entity";
import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from "typeorm";

@Entity('device_latest_metrics')
export class DeviceLatestMetric {
    @PrimaryColumn({ type: 'bigint' })
    device_id!: number;

    @PrimaryColumn()
    metric_name!: string;

    @Column({ type: 'timestamptz' })
    timestamp!: Date;

    @Column({ type: 'bigint', nullable: true })
    val_int?: number;

    @Column({ type: 'double precision', nullable: true })
    val_double?: number;

    @Column({ type: 'text', nullable: true })
    val_string?: string;

    @Column({ type: 'boolean', nullable: true })
    val_boolean?: boolean;

    @Column({ type: 'jsonb', nullable: true })
    val_json?: string;

    @ManyToOne(() => Device, (device) => device.telemetries, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'device_id' })
    device!: Device[];
}
