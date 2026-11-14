import { Column, Entity, JoinColumn, OneToOne, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { Dashboard } from './dashboard.entity';

@Entity('custom_dashboards')
export class CustomDashboard {
  @PrimaryColumn({ name: 'dashboard_id', type: 'bigint' })
  dashboardId!: string;

  @Column({ name: 'custom_html', type: 'text' })
  customHtml!: string | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date | null;

  @OneToOne(() => Dashboard, (dashboard) => dashboard.customDashboard, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'dashboard_id' })
  dashboard?: Dashboard;
}
