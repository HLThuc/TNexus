import { Device } from '@/devices/entities/device.entity';
import type { MetricDataType } from '@/shared/data/common.data';
import { DataTypeEnum } from '@/shared/data/common.enum';
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { AttributeScopeEnum } from '../constants/attribute.data';

@Entity('attributes')
export class Attribute {
  @PrimaryColumn({ name: 'device_id', type: 'bigint' })
  deviceId!: string;

  @PrimaryColumn({ type: 'enum', enum: AttributeScopeEnum })
  scope!: AttributeScopeEnum;

  @PrimaryColumn({ type: 'text' })
  key!: string;

  @Column({ name: 'value_type', type: 'enum', enum: DataTypeEnum })
  valueType!: DataTypeEnum;

  @Column({ type: 'jsonb' })
  value!: MetricDataType;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz', nullable: true })
  updatedAt!: Date | null;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt!: Date | null;

  @ManyToOne(() => Device, (device) => device.attributes, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'device_id' })
  device!: Device;
}
