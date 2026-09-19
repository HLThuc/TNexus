import { Device } from '@/devices/entities/device.entity';
import type { TelemetryBodyData } from '@/telemetry/constants/telemetry.data';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { RpcPersistentStatusEnum } from '../constants/rpc.data';

@Entity('rpc_persistent')
export class RpcPersistent {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'device_id', type: 'bigint' })
  deviceId!: string;

  @Column({ enum: RpcPersistentStatusEnum })
  status!: RpcPersistentStatusEnum;

  @Column({ name: 'is_two_way', type: 'boolean' })
  IsTwoWay!: boolean;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ type: 'int' })
  timeout!: number;

  @Column({ type: 'jsonb' })
  request!: TelemetryBodyData;

  @Column({ type: 'jsonb', nullable: true })
  response?: TelemetryBodyData;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @ManyToOne(() => Device, (device) => device.rpcPersistents, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'device_id' })
  device!: Device;
}
