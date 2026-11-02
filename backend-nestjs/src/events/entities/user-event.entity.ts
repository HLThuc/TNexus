import { User } from '@/users/entities/user.entity';
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Event } from './event.entity';

@Entity('user_events')
@Index(['userId', 'eventId'], { unique: true })
export class UserEvent {
  @PrimaryColumn({ name: 'user_id', type: 'bigint' })
  @Index()
  userId!: string;

  @PrimaryColumn({ name: 'event_id', type: 'bigint' })
  eventId!: string;

  @Column({ name: 'is_read', type: 'boolean', default: false })
  isRead!: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  timestamp!: Date;

  @ManyToOne(() => User, (user) => user.userEvents, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @ManyToOne(() => Event, (event) => event.userEvents, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'event_id' })
  event?: Event;
}
