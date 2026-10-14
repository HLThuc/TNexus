import { Device } from '@/devices/entities/device.entity';
import type { Jsonb } from '@/shared/data/common.data';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { DeviceEventStatusEnum, DeviceEventTypeEnum } from '../constants/device-event.data';
import { UserDeviceEvent } from './user-device-event.entity';

@Entity('device_events')
export class DeviceEvent {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'device_id', type: 'bigint' })
  deviceId!: string;

  @Column({ type: 'enum', enum: DeviceEventTypeEnum })
  type!: DeviceEventTypeEnum;

  @Column({ type: 'enum', enum: DeviceEventStatusEnum })
  status!: DeviceEventStatusEnum;

  @Column()
  message!: string;

  @Column({ type: 'jsonb', nullable: true })
  detail!: Jsonb | null;

  @CreateDateColumn({ type: 'timestamptz' })
  @Index()
  timestamp!: Date;

  @ManyToOne(() => Device, (device) => device.deviceEvents, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'device_id' })
  device?: Device;

  @OneToMany(() => UserDeviceEvent, (userDeviceEvent) => userDeviceEvent.deviceEvent)
  userDeviceEvents?: UserDeviceEvent[];
}
