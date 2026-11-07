import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateDashboardData } from './constants/dashboard.data';
import { Dashboard } from './entities/dashboard.entity';

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Dashboard)
    private readonly dashboardRepository: Repository<Dashboard>,
  ) {}

  async updateDashboard(payload: CreateDashboardData, userId: string): Promise<void> {
    const { isCustom, name, customHtml, presetConfig } = payload;
    await this.dashboardRepository.save({
      userId,
      name,
      isCustom,
      presetConfig: presetConfig ? presetConfig : undefined,
      customHtml: customHtml ? customHtml : undefined,
    });
  }

  async getDashboard(userId: string): Promise<Partial<Dashboard> | null> {
    const dashboard = await this.dashboardRepository
      .createQueryBuilder('d')
      .where('d.user_id = :userId', { userId })
      .select(['d.name', 'd.isCustom', 'd.presetConfig', 'd.customHtml'])
      .getOne();
    return dashboard;
  }
}
