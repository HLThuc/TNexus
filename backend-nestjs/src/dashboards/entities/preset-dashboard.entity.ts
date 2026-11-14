import { Column, Entity, JoinColumn, OneToOne, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { WidgetUnion } from '../dto/dashboard.dto';
import { Dashboard } from './dashboard.entity';

@Entity('preset_dashboards')
export class PresetDashboard {
  @PrimaryColumn({ name: 'dashboard_id', type: 'bigint' })
  dashboardId!: string;

  @Column({ name: 'preset_config', type: 'jsonb' })
  presetConfig!: WidgetUnion[] | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date | null;

  @OneToOne(() => Dashboard, (dashboard) => dashboard.presetDashboard, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'dashboard_id' })
  dashboard?: Dashboard;
}
