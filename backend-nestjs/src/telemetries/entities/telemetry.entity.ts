import { Device } from "@/devices/entities/device.entity";
import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from "typeorm";


@Entity('telemetries')
export class Telemetry {
    @PrimaryColumn({ type: 'timestamptz' })
    timestamp!: Date;

    @PrimaryColumn({ name: 'device_id', type: 'bigint' })
    deviceId!: string;

    @PrimaryColumn({ name: 'metric_name' })
    metricName!: string;

    @Column({ name: 'val_int', type: 'bigint', nullable: true })
    valInt!: number|null;

    @Column({ name: 'val_double', type: 'double precision', nullable: true })
    valDouble!: number|null;

    @Column({ name: 'val_string', type: 'text', nullable: true })
    valString!: string|null;

    @Column({ name: 'val_boolean', type: 'boolean', nullable: true })
    valBoolean!: boolean|null;

    @Column({ name: 'val_json', type: 'jsonb', nullable: true })
    valJson!: Record<string, any>|null;

    @ManyToOne(() => Device, (device) => device.telemetries, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'device_id' })
    device!: Device;
}
