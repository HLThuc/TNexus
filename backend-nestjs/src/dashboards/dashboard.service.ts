import { JwtPayload } from '@/auth/constants/auth.data';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { CursorBasedPagiResponse } from '@/shared/dto/pagination.dto';
import { UserRoleEnum } from '@/users/constants/user.data';
import { UserService } from '@/users/user.service';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DataSource } from 'typeorm/browser';
import {
  CreateDashboardData,
  GetDashboardData,
  ListDashboardData,
  UpdateDashboardData,
} from './constants/dashboard.data';
import { CustomDashboard } from './entities/custom-dashboard.entity';
import { Dashboard } from './entities/dashboard.entity';
import { PresetDashboard } from './entities/preset-dashboard.entity';

@Injectable()
export class DashboardService implements OnModuleInit {
  private maxDashboardPerUser = 2;
  constructor(
    @InjectRepository(Dashboard)
    private readonly dashboardRepository: Repository<Dashboard>,
    @InjectRepository(PresetDashboard)
    private readonly presetDashboardRepository: Repository<PresetDashboard>,
    @InjectRepository(CustomDashboard)
    private readonly customDashboardRepository: Repository<CustomDashboard>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly userService: UserService,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit() {
    this.maxDashboardPerUser = +this.configService.get<number>('MAX_DASHBOARD_PER_USER', 2);
  }

  async createDashboard(payload: CreateDashboardData, currentUser: JwtPayload): Promise<Dashboard> {
    const { isCustom, isDefault, name, customHtml, presetConfig } = payload;
    let userId = payload.userId;
    if (userId) await this.userService.validateUserManager(currentUser, userId);
    else userId = currentUser.id;
    return await this.dataSource.transaction(async (manager) => {
      if (currentUser.role === UserRoleEnum.USER) {
        await manager.query(`SELECT pg_advisory_xact_lock(hashtextextended('dashboards:' || $1, 0))`, [userId]);
        const dashboardCount = await manager.count(Dashboard, { where: { userId } });
        if (dashboardCount >= this.maxDashboardPerUser) {
          throw new BadRequestException(ExceptionMessages.MAX_DASHBOARDS_REACHED);
        }
      }
      if (isDefault) {
        await manager.update(Dashboard, { userId }, { isDefault: false });
      }
      const dashboard = await manager.save(
        Dashboard,
        this.dashboardRepository.create({
          userId,
          name,
          isCustom,
          isDefault,
        }),
      );
      if (customHtml) {
        await manager.save(
          CustomDashboard,
          this.customDashboardRepository.create({
            dashboardId: dashboard.id,
            customHtml,
          }),
        );
      }
      if (presetConfig) {
        await manager.save(
          PresetDashboard,
          this.presetDashboardRepository.create({
            dashboardId: dashboard.id,
            presetConfig,
          }),
        );
      }
      return dashboard;
    });
  }

  async listDashboard(
    queryParams: ListDashboardData,
    currentUser: JwtPayload,
  ): Promise<{ data: Dashboard[]; pagination: CursorBasedPagiResponse }> {
    const { keyword, lastId, limit } = queryParams;
    let childUsers: string[] = [];
    const query = this.dashboardRepository
      .createQueryBuilder('db')
      .select(['db.id', 'db.userId', 'db.name', 'db.isDefault']);
    if (currentUser.role === UserRoleEnum.USER) {
      query.where('db.userId = :userId', { userId: currentUser.id });
    } else if (currentUser.role === UserRoleEnum.ADMIN) {
      childUsers = await this.userService.getDirectChildIds(currentUser.id);
      childUsers.push(currentUser.id);
      query.where('db.userId IN (:...userIds)', { userIds: childUsers });
    }
    if (keyword) {
      query.andWhere('db.name ILIKE :keyword', { keyword: `%${keyword}%` });
    }
    if (lastId !== undefined) {
      query.andWhere('db.id > :lastId', { lastId });
    }
    const take = limit || 5;
    const data = await query
      .take(take + 1)
      .orderBy('db.id', 'ASC')
      .getMany();
    if (!data.length) {
      return {
        data: [],
        pagination: {
          hasNextPage: false,
          lastId: lastId || '0',
          limit: take,
        },
      };
    }
    return {
      data: data.length === take + 1 ? data.slice(0, data.length - 1) : data,
      pagination: {
        hasNextPage: data.length === take + 1,
        lastId: lastId || '0',
        limit: take,
      },
    };
  }

  async updateDashboard(id: string, payload: UpdateDashboardData, currentUser: JwtPayload): Promise<void> {
    const { isCustom, isDefault, name, customHtml, presetConfig, userId: newUserId } = payload;
    const dashboard = await this.dashboardRepository.findOne({ where: { id } });
    if (!dashboard) throw new NotFoundException(ExceptionMessages.DASHBOARD_NOT_FOUND);
    const now = new Date();
    if (newUserId && newUserId !== currentUser.id) {
      await this.userService.validateAndGetUser(newUserId);
      if (currentUser.role === UserRoleEnum.USER) {
        throw new ForbiddenException(ExceptionMessages.NO_PERMISSION);
      }
    }
    if (currentUser.role === UserRoleEnum.ADMIN) {
      const childUsers = await this.userService.getDirectChildIds(currentUser.id);
      if ((newUserId && !childUsers.includes(newUserId)) || !childUsers.includes(dashboard.userId)) {
        throw new ForbiddenException(ExceptionMessages.NO_PERMISSION);
      }
    }
    const userId = newUserId || currentUser.id;
    await this.dataSource.transaction(async (manager) => {
      if (isDefault && !dashboard.isDefault) {
        await manager.update(Dashboard, { userId }, { isDefault: false });
      }
      await manager.update(
        Dashboard,
        { id },
        {
          userId,
          name,
          isCustom,
          isDefault,
        },
      );
      if (customHtml) {
        await manager
          .createQueryBuilder()
          .insert()
          .into(CustomDashboard)
          .values({
            dashboardId: dashboard.id,
            customHtml,
            updatedAt: now,
          })
          .orUpdate(['custom_html', 'updated_at'], ['dashboard_id'])
          .execute();
      }
      if (presetConfig) {
        await manager
          .createQueryBuilder()
          .insert()
          .into(PresetDashboard)
          .values({
            dashboardId: dashboard.id,
            presetConfig,
            updatedAt: now,
          })
          .orUpdate(['preset_config', 'updated_at'], ['dashboard_id'])
          .execute();
      }
    });
  }

  async getDashboard(id: string, currentUser: JwtPayload): Promise<GetDashboardData> {
    const dashboard = await this.dashboardRepository
      .createQueryBuilder('db')
      .leftJoinAndSelect('db.user', 'u')
      .select(['db.id', 'db.userId', 'db.name', 'db.isDefault', 'db.isCustom', 'u.id', 'u.name', 'u.email', 'u.role'])
      .leftJoinAndSelect('db.presetDashboard', 'pdb')
      .leftJoinAndSelect('db.customDashboard', 'cdb')
      .where('db.id = :id', { id })
      .getOne();
    if (!dashboard) throw new NotFoundException(ExceptionMessages.DASHBOARD_NOT_FOUND);
    const { userId, name, isDefault, isCustom, presetDashboard, customDashboard, user } = dashboard;
    if (userId !== currentUser.id) {
      await this.userService.validateUserManager(currentUser, dashboard.userId);
    }
    return {
      id,
      userId,
      isCustom,
      isDefault,
      name,
      user,
      presetConfig: presetDashboard?.presetConfig || null,
      customHtml: customDashboard?.customHtml || null,
    };
  }

  async deleteDashboard(id: string, currentUser: JwtPayload): Promise<boolean> {
    const dashboard = await this.dashboardRepository.findOne({ where: { id } });
    if (!dashboard) throw new NotFoundException(ExceptionMessages.DASHBOARD_NOT_FOUND);
    const { userId } = dashboard;
    if (userId !== currentUser.id) {
      await this.userService.validateUserManager(currentUser, dashboard.userId);
    }
    const res = await this.dashboardRepository.delete({ id });
    return res.affected !== 0;
  }
}
