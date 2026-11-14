import { Dashboard } from '@/dashboards/entities/dashboard.entity';
import { Device } from '@/devices/entities/device.entity';
import { UserEventPointer } from '@/events/entities/user-event-pointer.entity';
import { UserEvent } from '@/events/entities/user-event.entity';
import { Rule } from '@/rules/entities/rule.entity';
import { Exclude } from 'class-transformer';
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { UserRoleEnum, UserStatusEnum } from '../constants/user.data';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'parent_id', type: 'bigint', nullable: true })
  parentId!: string | null;

  @Column({ length: 255 })
  @Index({ unique: true })
  email!: string;

  @Column({ length: 150 })
  name!: string;

  @Column({ name: 'password_hash' })
  @Exclude()
  passwordHash!: string;

  @Column({
    type: 'enum',
    enum: UserRoleEnum,
    default: UserRoleEnum.USER,
  })
  role!: UserRoleEnum;

  @Column({
    type: 'enum',
    enum: UserStatusEnum,
    default: UserStatusEnum.ACTIVE,
  })
  status!: UserStatusEnum;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz', nullable: true })
  updatedAt!: Date | null;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt!: Date | null;

  @OneToMany(() => User, (child) => child.parent)
  children?: User[];

  @ManyToOne(() => User, (parent) => parent.children, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'parent_id' })
  parent?: User | null;

  @OneToMany(() => Device, (device) => device.user)
  devices?: Device[];

  @OneToMany(() => Rule, (rule) => rule.user)
  rules?: Rule[];

  @OneToMany(() => UserEvent, (userEvent) => userEvent.user)
  userEvents?: UserEvent[];

  @OneToOne(() => UserEventPointer, (userEventPointer) => userEventPointer.user)
  userEventPointer?: UserEventPointer;

  @OneToMany(() => Dashboard, (dashboard) => dashboard.user)
  dashboard?: Dashboard;
}
