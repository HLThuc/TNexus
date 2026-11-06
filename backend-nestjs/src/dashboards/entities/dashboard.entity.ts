import type { Jsonb } from '@/shared/data/common.data';
import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity('dashboards')
export class Dashboard {
  @PrimaryColumn({ type: 'bigint' })
  user_id!: string;

  @Column()
  name!: string;

  @Column({ name: 'is_custom', type: 'bool' })
  isCustom!: boolean;

  @Column({ name: 'preset_config', type: 'jsonb' })
  presetConfig!: Jsonb;

  @Column({ name: 'custom_html', type: 'text' })
  customHtml!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
