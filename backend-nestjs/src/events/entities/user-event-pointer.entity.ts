import { User } from '@/users/entities/user.entity';
import { Column, Entity, JoinColumn, OneToOne, PrimaryColumn } from 'typeorm';

@Entity('user_event_pointers')
export class UserEventPointer {
  @PrimaryColumn({ name: 'user_id', type: 'bigint' })
  userId!: string;

  @Column({ name: 'last_event_id', type: 'bigint' })
  lastEventId!: string;

  @OneToOne(() => User, (user) => user.userEventPointer, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;
}
