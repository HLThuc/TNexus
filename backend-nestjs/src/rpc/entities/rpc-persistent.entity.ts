import { Device } from '@/devices/entities/device.entity';
import type { Jsonb } from '@/shared/data/common.data';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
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
  @Index()
  deviceId!: string;

  @Column({ enum: RpcPersistentStatusEnum })
  status!: RpcPersistentStatusEnum;

  @Column({ name: 'is_two_way', type: 'boolean' })
  isTwoWay!: boolean;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt!: Date;

  /**
   * unit: second
   */
  @Column({ type: 'int' })
  timeout!: number;

  @Column({ type: 'jsonb' })
  request!: Jsonb;

  @Column({ type: 'jsonb', nullable: true })
  response!: Jsonb | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz', nullable: true })
  updatedAt!: Date | null;

  @ManyToOne(() => Device, (device) => device.rpcPersistents, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'device_id' })
  device?: Device;
}
