import type { Jsonb } from '@/shared/data/common.data';
import { Column, CreateDateColumn, Entity, Index, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { EventStatusEnum, EventTypeEnum } from '../constants/event.data';
import { UserEvent } from './user-event.entity';

@Entity('events')
export class Event {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'enum', enum: EventTypeEnum })
  type!: EventTypeEnum;

  @Column({ type: 'enum', enum: EventStatusEnum })
  status!: EventStatusEnum;

  @Column()
  message!: string;

  @Column({ type: 'jsonb', nullable: true })
  detail!: Jsonb | null;

  @CreateDateColumn({ type: 'timestamptz' })
  @Index()
  timestamp!: Date;

  @OneToMany(() => UserEvent, (userEvent) => userEvent.event)
  userEvents?: UserEvent[];
}
