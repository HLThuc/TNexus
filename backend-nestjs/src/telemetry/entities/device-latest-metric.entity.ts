import { Device } from '@/devices/entities/device.entity';
import { Column, DeleteDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';

@Entity('device_latest_metrics')
export class DeviceLatestMetric {
  @PrimaryColumn({ name: 'device_id', type: 'bigint' })
  deviceId!: string;

  @PrimaryColumn({ name: 'metric_name', length: 64 })
  metricName!: string;

  @Column({ type: 'timestamptz' })
  timestamp!: Date;

  @Column({ name: 'val_int', type: 'bigint', nullable: true })
  valInt!: number | null;

  @Column({ name: 'val_double', type: 'double precision', nullable: true })
  valDouble!: number | null;

  @Column({ name: 'val_string', type: 'text', nullable: true })
  valString!: string | null;

  @Column({ name: 'val_boolean', type: 'boolean', nullable: true })
  valBoolean!: boolean | null;

  @Column({ name: 'val_json', type: 'jsonb', nullable: true })
  valJson!: Record<string, any> | null;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz' })
  @Index({ nullFiltered: true })
  deletedAt!: Date | null;

  @Column({ name: 'last_deleted_at', type: 'timestamptz', nullable: true })
  lastDeletedAt!: Date | null;

  @ManyToOne(() => Device, (device) => device.deviceLatestMetrics, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'device_id' })
  device?: Device;
}
