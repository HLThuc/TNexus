import { User } from '@/users/entities/user.entity';
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { DeviceEvent } from './device-event.entity';

@Entity('user_device_events')
@Index(['userId', 'deviceEventId'], { unique: true })
export class UserDeviceEvent {
  @PrimaryColumn({ name: 'user_id', type: 'bigint' })
  @Index()
  userId!: string;

  @PrimaryColumn({ name: 'device_event_id', type: 'bigint' })
  deviceEventId!: string;

  @Column({ name: 'is_read', type: 'boolean', default: false })
  isRead!: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  timestamp!: Date;

  @ManyToOne(() => User, (user) => user.userDeviceEvents, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @ManyToOne(() => DeviceEvent, (deviceEvent) => deviceEvent.userDeviceEvents, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'device_event_id' })
  deviceEvent?: DeviceEvent;
}
