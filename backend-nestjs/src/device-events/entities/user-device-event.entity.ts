import { User } from '@/users/entities/user.entity';
import { Column, CreateDateColumn, Entity, Index, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { DeviceEvent } from './device-event.entity';

@Entity('user_device_events')
@Index(['userId', 'deviceEventId'], { unique: true })
export class UserDeviceEvent {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'user_id', type: 'bigint' })
  @Index()
  userId!: string;

  @Column({ name: 'device_event_id', type: 'bigint' })
  deviceEventId!: string;

  @Column({ name: 'is_read', type: 'boolean', default: false })
  isRead!: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  timestamp!: Date;

  @ManyToOne(() => User, (user) => user.userDeviceEvents, { onDelete: 'CASCADE' })
  user!: User;

  @ManyToOne(() => DeviceEvent, (deviceEvent) => deviceEvent.userDeviceEvents, { onDelete: 'CASCADE' })
  deviceEvent!: DeviceEvent;
}
