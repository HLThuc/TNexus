import { JwtPayload } from '@/auth/constants/auth.data';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { MockTransactionManager, QbMock } from '@/shared/data/common.data.mock';
import { UserRoleEnum, UserStatusEnum } from '@/users/constants/user.data';
import { UserService } from '@/users/user.service';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  CreateDashboardData,
  DashboardButtonEnum,
  DashboardTargetWithoutRpcScope,
  UpdateDashboardData,
} from './constants/dashboard.data';
import { DashboardService } from './dashboard.service';
import { WidgetUnion } from './dto/dashboard.dto';
import { CustomDashboard } from './entities/custom-dashboard.entity';
import { Dashboard } from './entities/dashboard.entity';
import { PresetDashboard } from './entities/preset-dashboard.entity';

// Prevent any real ioredis client from being created during tests.
jest.mock('ioredis', () =>
  jest.fn().mockImplementation(() => ({
    on: jest.fn(),
    once: jest.fn(),
    off: jest.fn(),
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
    getex: jest.fn(),
    hset: jest.fn(),
    pipeline: jest.fn().mockReturnValue({
      del: jest.fn().mockReturnThis(),
      hset: jest.fn().mockReturnThis(),
      expire: jest.fn().mockReturnThis(),
      setex: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    defineCommand: jest.fn(),
    quit: jest.fn().mockResolvedValue('OK'),
    disconnect: jest.fn(),
    status: 'ready',
  })),
);

// ---------------------------------------------------------------
// Query builder mock
// ---------------------------------------------------------------
function mockQueryBuilder(
  overrides: {
    getOne?: unknown;
    getMany?: unknown[];
    getRawOne?: unknown;
    getCount?: number;
  },
  repository: { createQueryBuilder: jest.Mock },
): QbMock {
  const chain: QbMock = {
    select: jest.fn<QbMock, [unknown]>(),
    where: jest.fn<QbMock, [string, Record<string, unknown>?]>(),
    andWhere: jest.fn<QbMock, [string, Record<string, unknown>?]>(),
    take: jest.fn<QbMock, [number]>(),
    orderBy: jest.fn<QbMock, [string, 'ASC' | 'DESC']>(),
    leftJoinAndSelect: jest.fn<QbMock, [string, string]>(),
    getRawOne: jest.fn<Promise<unknown>, []>().mockResolvedValue(overrides.getRawOne),
    getOne: jest.fn<Promise<unknown>, []>().mockResolvedValue(overrides.getOne),
    getMany: jest.fn<Promise<unknown[]>, []>().mockResolvedValue(overrides.getMany ?? []),
    getCount: jest.fn<Promise<number>, []>().mockResolvedValue(overrides.getCount ?? 0),
    insert: jest.fn<QbMock, []>(),
    into: jest.fn<QbMock, [unknown]>(),
    values: jest.fn<QbMock, [unknown]>(),
    orUpdate: jest.fn<QbMock, [unknown, unknown, unknown?]>(),
    withDeleted: jest.fn<QbMock, []>(),
    execute: jest.fn<Promise<unknown>, []>().mockResolvedValue({}),
  };
  chain.select.mockReturnValue(chain);
  chain.where.mockReturnValue(chain);
  chain.andWhere.mockReturnValue(chain);
  chain.take.mockReturnValue(chain);
  chain.orderBy.mockReturnValue(chain);
  chain.leftJoinAndSelect.mockReturnValue(chain);
  chain.insert.mockReturnValue(chain);
  chain.into.mockReturnValue(chain);
  chain.values.mockReturnValue(chain);
  chain.orUpdate.mockReturnValue(chain);
  repository.createQueryBuilder.mockReturnValue(chain);
  return chain;
}

// ---------------------------------------------------------------
// Sample widget fixture (discriminated union, matches WidgetUnion)
// ---------------------------------------------------------------
const sampleWidget: WidgetUnion = {
  type: DashboardButtonEnum.VALUE_TABLE,
  name: 'widget-1',
  layout: { x: 0, y: 0, width: 1, height: 1 },
  target: {
    deviceId: 'dev-1',
    metricName: 'temp',
    scope: DashboardTargetWithoutRpcScope.TELEMETRY,
  },
};

describe('DashboardService', () => {
  let service: DashboardService;
  let module: TestingModule;

  let dashboardRepository: {
    create: jest.Mock;
    createQueryBuilder: jest.Mock;
    findOne: jest.Mock;
    delete: jest.Mock;
  };
  let presetDashboardRepository: { create: jest.Mock };
  let customDashboardRepository: { create: jest.Mock };
  let dataSource: {
    transaction: jest.Mock<Promise<unknown>, [(m: MockTransactionManager) => Promise<unknown>]>;
  };
  let userService: {
    validateUserManager: jest.Mock;
    validateManagerAndGet: jest.Mock;
    validateAndGetUser: jest.Mock;
    getDirectChildIds: jest.Mock;
  };
  let configService: { get: jest.Mock };

  const mockJwtPayload: JwtPayload = {
    id: '1',
    email: 'admin@example.com',
    role: UserRoleEnum.SUPER_ADMIN,
    status: UserStatusEnum.ACTIVE,
  };

  const mockUserPayload: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.USER };
  const mockAdminPayload: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.ADMIN };

  const mockDashboard = {
    id: 'dash-1',
    userId: '1',
    name: 'Dash 1',
    isDefault: true,
    isCustom: false,
  } as unknown as Dashboard;

  beforeEach(async () => {
    dashboardRepository = {
      create: jest.fn().mockImplementation((d: unknown) => d),
      createQueryBuilder: jest.fn(),
      findOne: jest.fn(),
      delete: jest.fn(),
    };
    presetDashboardRepository = { create: jest.fn().mockImplementation((d: unknown) => d) };
    customDashboardRepository = { create: jest.fn().mockImplementation((d: unknown) => d) };
    dataSource = {
      transaction: jest.fn<Promise<unknown>, [(m: MockTransactionManager) => Promise<unknown>]>(),
    };
    userService = {
      validateUserManager: jest.fn().mockResolvedValue({}),
      validateManagerAndGet: jest.fn().mockResolvedValue({}),
      validateAndGetUser: jest.fn().mockResolvedValue({}),
      getDirectChildIds: jest.fn().mockResolvedValue([]),
    };
    configService = {
      get: jest.fn().mockImplementation((key: string, defaultValue?: unknown) => {
        if (key === 'MAX_DASHBOARD_PER_USER') return defaultValue ?? 2;
        return defaultValue;
      }),
    };

    module = await Test.createTestingModule({
      providers: [
        DashboardService,
        { provide: getRepositoryToken(Dashboard), useValue: dashboardRepository },
        { provide: getRepositoryToken(PresetDashboard), useValue: presetDashboardRepository },
        { provide: getRepositoryToken(CustomDashboard), useValue: customDashboardRepository },
        { provide: DataSource, useValue: dataSource },
        { provide: UserService, useValue: userService },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    service = module.get<DashboardService>(DashboardService);
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // =========================================================
  // onModuleInit
  // =========================================================
  describe('onModuleInit', () => {
    it('should load maxDashboardPerUser from config', () => {
      service.onModuleInit();
      expect(configService.get).toHaveBeenCalledWith('MAX_DASHBOARD_PER_USER', 2);
    });
  });

  // =========================================================
  // createDashboard
  // =========================================================
  describe('createDashboard', () => {
    const payload: CreateDashboardData = {
      name: 'Dash 1',
      isCustom: false,
      isDefault: true,
    };

    let managerMock: MockTransactionManager;

    beforeEach(() => {
      managerMock = {
        query: jest.fn().mockResolvedValue(undefined),
        count: jest.fn().mockResolvedValue(0),
        save: jest.fn().mockResolvedValue({ ...mockDashboard, id: 'dash-1' }),
        update: jest.fn().mockResolvedValue(undefined),
        createQueryBuilder: jest.fn(),
      };
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(managerMock),
      );
    });

    it('should validate manager when payload.userId provided', async () => {
      const payloadWithUser: CreateDashboardData = { ...payload, userId: '2' };

      await service.createDashboard(payloadWithUser, mockJwtPayload);

      expect(userService.validateManagerAndGet).toHaveBeenCalledWith(mockJwtPayload, '2');
    });

    it('should use currentUser.id when payload.userId missing', async () => {
      await service.createDashboard(payload, mockJwtPayload);

      expect(managerMock.save).toHaveBeenCalledWith(Dashboard, expect.objectContaining({ userId: mockJwtPayload.id }));
    });

    it('should enforce max dashboard limit for USER role', async () => {
      managerMock.count.mockResolvedValue(2);

      await expect(service.createDashboard(payload, mockUserPayload)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createDashboard(payload, mockUserPayload)).rejects.toThrow(
        ExceptionMessages.MAX_DASHBOARDS_REACHED,
      );
    });

    it('should acquire advisory lock only for USER role', async () => {
      await service.createDashboard(payload, mockUserPayload);
      expect(managerMock.query).toHaveBeenCalledWith(expect.stringContaining('pg_advisory_xact_lock'), [
        mockUserPayload.id,
      ]);

      managerMock.query.mockClear();
      await service.createDashboard(payload, mockJwtPayload); // SUPER_ADMIN
      expect(managerMock.query).not.toHaveBeenCalled();
    });

    it('should unset default on other dashboards when isDefault', async () => {
      await service.createDashboard(payload, mockJwtPayload);

      expect(managerMock.update).toHaveBeenCalledWith(Dashboard, { userId: mockJwtPayload.id }, { isDefault: false });
    });

    it('should NOT unset default when isDefault false', async () => {
      const payloadNoDefault: CreateDashboardData = { ...payload, isDefault: false };

      await service.createDashboard(payloadNoDefault, mockJwtPayload);

      expect(managerMock.update).not.toHaveBeenCalled();
    });

    it('should save CustomDashboard when customHtml provided', async () => {
      const payloadWithHtml: CreateDashboardData = {
        ...payload,
        isCustom: true,
        customHtml: '<div>hi</div>',
      };

      await service.createDashboard(payloadWithHtml, mockJwtPayload);

      expect(managerMock.save).toHaveBeenCalledWith(
        CustomDashboard,
        expect.objectContaining({ dashboardId: 'dash-1', customHtml: '<div>hi</div>' }),
      );
    });

    it('should save PresetDashboard when presetConfig provided', async () => {
      const payloadWithPreset: CreateDashboardData = {
        ...payload,
        presetConfig: [sampleWidget],
      };

      await service.createDashboard(payloadWithPreset, mockJwtPayload);

      expect(managerMock.save).toHaveBeenCalledWith(
        PresetDashboard,
        expect.objectContaining({ dashboardId: 'dash-1', presetConfig: [sampleWidget] }),
      );
    });

    it('should return dashboard from transaction', async () => {
      const result = await service.createDashboard(payload, mockJwtPayload);

      expect(result).toEqual({ ...mockDashboard, id: 'dash-1' });
    });
  });

  // =========================================================
  // listDashboard
  // =========================================================
  describe('listDashboard', () => {
    it('should filter by currentUser.id for USER role', async () => {
      const qb = mockQueryBuilder({ getMany: [] }, dashboardRepository);

      await service.listDashboard({}, mockUserPayload);

      expect(qb.where).toHaveBeenCalledWith('db.userId = :userId', { userId: mockUserPayload.id });
    });

    it('should filter by child users + currentUser for ADMIN role', async () => {
      userService.getDirectChildIds.mockResolvedValue(['2', '3']);
      const qb = mockQueryBuilder({ getMany: [] }, dashboardRepository);

      await service.listDashboard({}, mockAdminPayload);

      expect(qb.where).toHaveBeenCalledWith('db.userId IN (:...userIds)', {
        userIds: ['2', '3', mockAdminPayload.id],
      });
    });

    it('should apply keyword filter', async () => {
      const qb = mockQueryBuilder({ getMany: [] }, dashboardRepository);

      await service.listDashboard({ keyword: 'foo' }, mockJwtPayload);

      expect(qb.andWhere).toHaveBeenCalledWith('db.name ILIKE :keyword', { keyword: '%foo%' });
    });

    it('should apply lastId cursor', async () => {
      const qb = mockQueryBuilder({ getMany: [] }, dashboardRepository);

      await service.listDashboard({ lastId: '5' }, mockJwtPayload);

      expect(qb.andWhere).toHaveBeenCalledWith('db.id > :lastId', { lastId: '5' });
    });

    it('should use default limit 5', async () => {
      const qb = mockQueryBuilder({ getMany: [] }, dashboardRepository);

      await service.listDashboard({}, mockJwtPayload);

      expect(qb.take).toHaveBeenCalledWith(6); // limit + 1
    });

    it('should return empty when no data', async () => {
      mockQueryBuilder({ getMany: [] }, dashboardRepository);

      const result = await service.listDashboard({}, mockJwtPayload);

      expect(result.data).toEqual([]);
      expect(result.pagination.hasNextPage).toBe(false);
    });

    it('should set hasNextPage true and slice last item when result > limit', async () => {
      mockQueryBuilder(
        { getMany: [{ id: '1' }, { id: '2' }, { id: '3' }, { id: '4' }, { id: '5' }, { id: '6' }] },
        dashboardRepository,
      );

      const result = await service.listDashboard({ limit: 5 }, mockJwtPayload);

      expect(result.data).toHaveLength(5);
      expect(result.pagination.hasNextPage).toBe(true);
    });

    it('should not slice when result <= limit', async () => {
      mockQueryBuilder({ getMany: [{ id: '1' }, { id: '2' }] }, dashboardRepository);

      const result = await service.listDashboard({ limit: 5 }, mockJwtPayload);

      expect(result.data).toHaveLength(2);
      expect(result.pagination.hasNextPage).toBe(false);
    });
  });

  // =========================================================
  // updateDashboard
  // =========================================================
  describe('updateDashboard', () => {
    const payload: UpdateDashboardData = {
      name: 'Updated',
      isCustom: false,
      isDefault: true,
    };

    let managerMock: MockTransactionManager;

    beforeEach(() => {
      managerMock = {
        query: jest.fn().mockResolvedValue(undefined),
        count: jest.fn().mockResolvedValue(0),
        save: jest.fn().mockResolvedValue(undefined),
        update: jest.fn().mockResolvedValue(undefined),
        createQueryBuilder: jest.fn(),
      };
      dataSource.transaction.mockImplementation(async (cb: (m: MockTransactionManager) => Promise<unknown>) =>
        cb(managerMock),
      );
      dashboardRepository.findOne.mockResolvedValue(mockDashboard);
    });

    it('should throw NotFoundException when dashboard not found', async () => {
      dashboardRepository.findOne.mockResolvedValue(null);

      await expect(service.updateDashboard('missing', payload, mockJwtPayload)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('should validate new user when newUserId differs from currentUser', async () => {
      const payloadWithUser: UpdateDashboardData = { ...payload, userId: '2' };

      await service.updateDashboard('dash-1', payloadWithUser, mockJwtPayload);

      expect(userService.validateAndGetUser).toHaveBeenCalledWith('2');
    });

    it('should throw NotFoundException when USER changes userId to another user', async () => {
      const payloadWithUser: UpdateDashboardData = { ...payload, userId: '2' };

      await expect(service.updateDashboard('dash-1', payloadWithUser, mockUserPayload)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('should throw NotFoundException when ADMIN newUserId not in child list', async () => {
      userService.getDirectChildIds.mockResolvedValue(['2']);
      const payloadWithUser: UpdateDashboardData = { ...payload, userId: '99' };

      await expect(service.updateDashboard('dash-1', payloadWithUser, mockAdminPayload)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('should throw NotFoundException when ADMIN cannot manage dashboard owner', async () => {
      userService.getDirectChildIds.mockResolvedValue(['2']); // doesn't include dashboard.userId = '1'
      dashboardRepository.findOne.mockResolvedValue({ ...mockDashboard, userId: '1' });

      await expect(service.updateDashboard('dash-1', payload, mockAdminPayload)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('should update and unset default when isDefault and dashboard not default', async () => {
      dashboardRepository.findOne.mockResolvedValue({ ...mockDashboard, isDefault: false });

      await service.updateDashboard('dash-1', payload, mockJwtPayload);

      expect(managerMock.update).toHaveBeenCalledWith(Dashboard, { userId: mockJwtPayload.id }, { isDefault: false });
      expect(managerMock.update).toHaveBeenCalledWith(
        Dashboard,
        { id: 'dash-1' },
        expect.objectContaining({ isDefault: true }),
      );
    });

    it('should upsert CustomDashboard when customHtml provided', async () => {
      const insertQb = mockQueryBuilder({}, { createQueryBuilder: managerMock.createQueryBuilder });
      const payloadWithHtml: UpdateDashboardData = {
        ...payload,
        isCustom: true,
        customHtml: '<div>hi</div>',
      };

      await service.updateDashboard('dash-1', payloadWithHtml, mockJwtPayload);

      expect(insertQb.into).toHaveBeenCalledWith(CustomDashboard);
      expect(insertQb.values).toHaveBeenCalledWith(
        expect.objectContaining({ dashboardId: 'dash-1', customHtml: '<div>hi</div>' }),
      );
      expect(insertQb.orUpdate).toHaveBeenCalledWith(['custom_html', 'updated_at'], ['dashboard_id']);
    });

    it('should upsert PresetDashboard when presetConfig provided', async () => {
      const insertQb = mockQueryBuilder({}, { createQueryBuilder: managerMock.createQueryBuilder });
      const payloadWithPreset: UpdateDashboardData = {
        ...payload,
        presetConfig: [sampleWidget],
      };

      await service.updateDashboard('dash-1', payloadWithPreset, mockJwtPayload);

      expect(insertQb.into).toHaveBeenCalledWith(PresetDashboard);
      expect(insertQb.values).toHaveBeenCalledWith(
        expect.objectContaining({ dashboardId: 'dash-1', presetConfig: [sampleWidget] }),
      );
    });
  });

  // =========================================================
  // getDashboard
  // =========================================================
  describe('getDashboard', () => {
    it('should throw NotFoundException when not found', async () => {
      mockQueryBuilder({ getOne: null }, dashboardRepository);

      await expect(service.getDashboard('missing', mockJwtPayload)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('should skip ownership check when userId === currentUser.id', async () => {
      mockQueryBuilder({ getOne: { ...mockDashboard, userId: mockJwtPayload.id } }, dashboardRepository);

      await service.getDashboard('dash-1', mockJwtPayload);

      expect(userService.validateUserManager).not.toHaveBeenCalled();
    });

    it('should validate ownership when userId differs', async () => {
      mockQueryBuilder({ getOne: { ...mockDashboard, userId: '2' } }, dashboardRepository);

      await service.getDashboard('dash-1', mockJwtPayload);

      expect(userService.validateUserManager).toHaveBeenCalledWith(mockJwtPayload, '2');
    });

    it('should return presetConfig and customHtml when present', async () => {
      mockQueryBuilder(
        {
          getOne: {
            ...mockDashboard,
            userId: mockJwtPayload.id,
            presetDashboard: { presetConfig: [sampleWidget] },
            customDashboard: { customHtml: '<div>x</div>' },
            user: { id: '1' },
          },
        },
        dashboardRepository,
      );

      const result = await service.getDashboard('dash-1', mockJwtPayload);

      expect(result.presetConfig).toEqual([sampleWidget]);
      expect(result.customHtml).toBe('<div>x</div>');
    });

    it('should return null for missing presetConfig / customHtml', async () => {
      mockQueryBuilder(
        {
          getOne: {
            ...mockDashboard,
            userId: mockJwtPayload.id,
            presetDashboard: null,
            customDashboard: null,
            user: { id: '1' },
          },
        },
        dashboardRepository,
      );

      const result = await service.getDashboard('dash-1', mockJwtPayload);

      expect(result.presetConfig).toBeNull();
      expect(result.customHtml).toBeNull();
    });
  });

  // =========================================================
  // deleteDashboard
  // =========================================================
  describe('deleteDashboard', () => {
    it('should throw NotFoundException when not found', async () => {
      dashboardRepository.findOne.mockResolvedValue(null);

      await expect(service.deleteDashboard('missing', mockJwtPayload)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('should skip ownership check when userId === currentUser.id', async () => {
      dashboardRepository.findOne.mockResolvedValue({ ...mockDashboard, userId: mockJwtPayload.id });
      dashboardRepository.delete.mockResolvedValue({ affected: 1 });

      await service.deleteDashboard('dash-1', mockJwtPayload);

      expect(userService.validateUserManager).not.toHaveBeenCalled();
    });

    it('should validate ownership when userId differs', async () => {
      dashboardRepository.findOne.mockResolvedValue({ ...mockDashboard, userId: '2' });
      dashboardRepository.delete.mockResolvedValue({ affected: 1 });

      await service.deleteDashboard('dash-1', mockJwtPayload);

      expect(userService.validateUserManager).toHaveBeenCalledWith(mockJwtPayload, '2');
    });

    it('should return true when deleted', async () => {
      dashboardRepository.findOne.mockResolvedValue({ ...mockDashboard, userId: mockJwtPayload.id });
      dashboardRepository.delete.mockResolvedValue({ affected: 1 });

      const result = await service.deleteDashboard('dash-1', mockJwtPayload);

      expect(result).toBe(true);
    });

    it('should return false when nothing deleted', async () => {
      dashboardRepository.findOne.mockResolvedValue({ ...mockDashboard, userId: mockJwtPayload.id });
      dashboardRepository.delete.mockResolvedValue({ affected: 0 });

      const result = await service.deleteDashboard('dash-1', mockJwtPayload);

      expect(result).toBe(false);
    });
  });
});
