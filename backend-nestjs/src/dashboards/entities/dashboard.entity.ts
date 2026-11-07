import { User } from '@/users/entities/user.entity';
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { WidgetUnion } from '../constants/dashboard.dto';

@Entity('dashboards')
export class Dashboard {
  @PrimaryColumn({ name: 'user_id', type: 'bigint' })
  userId!: string;

  @Column()
  name!: string;

  @Column({ name: 'is_custom', type: 'bool' })
  isCustom!: boolean;

  @Column({ name: 'preset_config', type: 'jsonb' })
  presetConfig!: WidgetUnion[] | null;

  @Column({ name: 'custom_html', type: 'text' })
  customHtml!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date | null;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz' })
  deletedAt!: Date | null;

  @OneToOne(() => User, (user) => user.dashboard, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;
}
