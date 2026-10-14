import { Attribute } from '@/attributes/entities/attribute.entity';
import { DeviceEvent } from '@/device-events/entities/device-event.entity';
import { RpcPersistent } from '@/rpc/entities/rpc-persistent.entity';
import { DeviceLatestMetric } from '@/telemetry/entities/device-latest-metric.entity';
import { User } from '@/users/entities/user.entity';
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { DeviceStatusEnum } from '../constants/device.data';

@Entity('devices')
export class Device {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'user_id', type: 'bigint' })
  @Index()
  userId!: string;

  @Column()
  name!: string;

  @Column({ unique: true })
  token!: string;

  @Column({
    type: 'enum',
    enum: DeviceStatusEnum,
    default: DeviceStatusEnum.OFFLINE,
  })
  status!: DeviceStatusEnum;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz', nullable: true })
  updatedAt!: Date | null;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt!: Date | null;

  @ManyToOne(() => User, (user) => user.devices, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @OneToMany(() => DeviceLatestMetric, (deviceLatestMetric) => deviceLatestMetric.device)
  deviceLatestMetrics?: DeviceLatestMetric[];

  @OneToMany(() => Attribute, (attribute) => attribute.device)
  attributes?: Attribute[];

  @OneToMany(() => RpcPersistent, (rpcPersistent) => rpcPersistent.device)
  rpcPersistents?: RpcPersistent[];

  @OneToMany(() => DeviceEvent, (deviceEvent) => deviceEvent.device)
  deviceEvents?: DeviceEvent[];
}
