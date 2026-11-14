import { User } from '@/users/entities/user.entity';
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { CustomDashboard } from './custom-dashboard.entity';
import { PresetDashboard } from './preset-dashboard.entity';

@Entity('dashboards')
export class Dashboard {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'user_id', type: 'bigint' })
  @Index()
  userId!: string;

  @Column()
  name!: string;

  @Column({ name: 'is_custom', type: 'bool' })
  isCustom!: boolean;

  @Column({ name: 'is_default', type: 'bool' })
  isDefault!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date | null;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz' })
  deletedAt!: Date | null;

  @ManyToOne(() => User, (user) => user.dashboard, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @OneToOne(() => PresetDashboard, (presetDashboard) => presetDashboard.dashboard)
  presetDashboard?: PresetDashboard;

  @OneToOne(() => CustomDashboard, (customDashboard) => customDashboard.dashboard)
  customDashboard?: CustomDashboard;
}
