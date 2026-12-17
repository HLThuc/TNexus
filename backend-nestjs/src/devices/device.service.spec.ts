import { JwtPayload } from '@/auth/constants/auth.data';
import { CacheService } from '@/local-cache/local-cache.service';
import { RedisService } from '@/redis/redis.service';
import { UserRoleEnum, UserStatusEnum } from '@/users/constants/user.data';
import { UserService } from '@/users/user.service';
import { BadRequestException, ForbiddenException, NotFoundException, RequestTimeoutException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { DeviceStatusEnum } from './constants/device.data';
import { DeviceService } from './device.service';
import { Device } from './entities/device.entity';

jest.mock('@/shared/utils/mqtt.util', () => ({
  MqttPublish: {
    deviceStatus: jest.fn(),
  },
}));

type TxManager = {
  query: jest.Mock;
  count: jest.Mock;
  save: jest.Mock;
  findOne: jest.Mock;
};

import { MqttPublish } from '@/shared/utils/mqtt.util';

describe('DeviceService', () => {
  let service: DeviceService;
  let deviceRepository: {
    findOne: jest.Mock;
    createQueryBuilder: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    softDelete: jest.Mock;
  };
  let redisService: {
    get: jest.Mock;
    set: jest.Mock;
    del: jest.Mock;
    hgetallEx: jest.Mock;
    publish: jest.Mock;
    subscribe: jest.Mock;
    redisClient: {
      hset: jest.Mock;
      getex: jest.Mock;
      pipeline: jest.Mock;
      defineCommand: jest.Mock;
      getDeviceByToken: jest.Mock;
    };
  };
  let configService: { get: jest.Mock };
  let eventEmitter: { emit: jest.Mock };
  let userService: {
    validateAndGetUser: jest.Mock;
    validateManagerAndGet: jest.Mock;
    getSuperAdminId: jest.Mock;
  };
  let dataSource: { transaction: jest.Mock };
  let cache: { get: jest.Mock; set: jest.Mock; del: jest.Mock };
  let module: TestingModule;
  let pipelineMock: {
    del: jest.Mock;
    hset: jest.Mock;
    expire: jest.Mock;
    setex: jest.Mock;
    exec: jest.Mock;
  };

  function mockTransaction(manager: Partial<TxManager>): void {
    const m: TxManager = {
      query: jest.fn().mockResolvedValue(undefined),
      count: jest.fn().mockResolvedValue(0),
      save: jest.fn(),
      findOne: jest.fn(),
      ...manager,
    };
    dataSource.transaction.mockImplementation(async (cb: (mgr: TxManager) => Promise<unknown>): Promise<unknown> =>
      cb(m),
    );
  }

  const mockJwtPayload: JwtPayload = {
    id: '1',
    email: 'admin@example.com',
    role: UserRoleEnum.SUPER_ADMIN,
    status: UserStatusEnum.ACTIVE,
  };

  const mockSafeUser = {
    id: '2',
    email: 'user@example.com',
    name: 'user name',
    role: UserRoleEnum.USER,
    status: UserStatusEnum.ACTIVE,
    parentId: '1',
    createdAt: new Date(),
  };

  const mockDevice = {
    id: 'dev-1',
    userId: '2',
    name: 'device 1',
    token: 'token-1',
    status: DeviceStatusEnum.OFFLINE,
  };

  beforeEach(async () => {
    pipelineMock = {
      del: jest.fn().mockReturnThis(),
      hset: jest.fn().mockReturnThis(),
      expire: jest.fn().mockReturnThis(),
      setex: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    };

    deviceRepository = {
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      softDelete: jest.fn(),
    };

    redisService = {
      get: jest.fn(),
      set: jest.fn(),
      del: jest.fn(),
      hgetallEx: jest.fn(),
      publish: jest.fn().mockResolvedValue(undefined),
      subscribe: jest.fn().mockResolvedValue({ unsubscribe: jest.fn() }),
      redisClient: {
        hset: jest.fn(),
        getex: jest.fn(),
        pipeline: jest.fn().mockReturnValue(pipelineMock),
        defineCommand: jest.fn(),
        getDeviceByToken: jest.fn(),
      },
    };

    configService = {
      get: jest.fn().mockImplementation((_key: string, defaultValue?: unknown) => defaultValue ?? 2),
    };

    eventEmitter = { emit: jest.fn() };

    userService = {
      validateAndGetUser: jest.fn(),
      validateManagerAndGet: jest.fn(),
      getSuperAdminId: jest.fn().mockReturnValue('1'),
    };

    dataSource = { transaction: jest.fn() };

    cache = {
      get: jest.fn(),
      set: jest.fn(),
      del: jest.fn(),
    };

    module = await Test.createTestingModule({
      providers: [
        DeviceService,
        { provide: getRepositoryToken(Device), useValue: deviceRepository },
        { provide: RedisService, useValue: redisService },
        { provide: ConfigService, useValue: configService },
        { provide: EventEmitter2, useValue: eventEmitter },
        { provide: UserService, useValue: userService },
        { provide: DataSource, useValue: dataSource },
        { provide: CacheService, useValue: cache },
      ],
    }).compile();

    service = module.get(DeviceService);
    await service.onApplicationBootstrap();
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
  });

  function mockQueryBuilder(overrides: { getOne?: unknown; getMany?: unknown; getCount?: unknown }) {
    const chain = {
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      orWhere: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(overrides.getOne),
      getMany: jest.fn().mockResolvedValue(overrides.getMany ?? []),
      getCount: jest.fn().mockResolvedValue(overrides.getCount ?? 0),
    };
    deviceRepository.createQueryBuilder.mockReturnValue(chain);
    return chain;
  }

  describe('createDevice', () => {
    it('creates a device for the current user', async () => {
      const created = { ...mockDevice, userId: mockJwtPayload.id };
      deviceRepository.create.mockReturnValue(created);
      mockTransaction({
        save: jest.fn().mockResolvedValue(created),
        findOne: jest.fn().mockResolvedValue(created),
      });

      const result = await service.createDevice({ name: 'device 1', userId: '1' }, mockJwtPayload);

      expect(result).toEqual({
        id: created.id,
        name: created.name,
        status: created.status,
        token: created.token,
        userId: created.userId,
      });
    });

    it('validates manager when creating for another user', async () => {
      const admin: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.ADMIN };
      userService.validateManagerAndGet.mockResolvedValue(mockSafeUser);
      const created = { ...mockDevice };
      deviceRepository.create.mockReturnValue(created);
      mockTransaction({
        save: jest.fn().mockResolvedValue(created),
        findOne: jest.fn().mockResolvedValue(created),
      });

      await service.createDevice({ name: 'device 1', userId: '2' }, admin);

      expect(userService.validateManagerAndGet).toHaveBeenCalledWith(admin, '2');
    });

    it('rejects when a normal user reaches the device limit', async () => {
      const user: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.USER };
      deviceRepository.create.mockReturnValue({ ...mockDevice });
      mockTransaction({
        count: jest.fn().mockResolvedValue(2),
        save: jest.fn(),
        findOne: jest.fn(),
      });

      await expect(service.createDevice({ name: 'device 1', userId: '1' }, user)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('rejects when transaction returns null', async () => {
      deviceRepository.create.mockReturnValue({});
      mockTransaction({
        save: jest.fn().mockResolvedValue({ id: 'x' }),
        findOne: jest.fn().mockResolvedValue(null),
      });

      await expect(service.createDevice({ name: 'device 1', userId: '1' }, mockJwtPayload)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  describe('getDeviceFromUserId', () => {
    it('returns empty result when there are no devices', async () => {
      mockQueryBuilder({ getCount: 0, getMany: [] });

      const result = await service.getDeviceFromUserId(undefined, mockJwtPayload, 1, 10);

      expect(result.data).toEqual([]);
      expect(result.pagination.totalItem).toBe(0);
      expect(result.pagination.totalPage).toBe(0);
    });

    it('returns empty result when page is beyond total pages', async () => {
      mockQueryBuilder({ getCount: 5, getMany: [] });

      const result = await service.getDeviceFromUserId(undefined, mockJwtPayload, 3, 10);

      expect(result.data).toEqual([]);
      expect(result.pagination.totalPage).toBe(0);
    });

    it('validates manager when querying another user', async () => {
      mockQueryBuilder({ getCount: 0, getMany: [] });
      userService.validateManagerAndGet.mockResolvedValue({
        ...mockSafeUser,
        role: UserRoleEnum.USER,
      });

      await service.getDeviceFromUserId('3', mockJwtPayload, 1, 10);

      expect(userService.validateManagerAndGet).toHaveBeenCalledWith(mockJwtPayload, '3');
    });

    it('maps online status from MQTT response', async () => {
      mockQueryBuilder({ getCount: 1, getMany: [{ ...mockDevice }] });
      (MqttPublish.deviceStatus as jest.Mock).mockImplementation((_e: unknown, reqId: string) => {
        setTimeout(() => service.handleStatusResponse(reqId, JSON.stringify({ 'token-1': true })), 0);
      });

      const result = await service.getDeviceFromUserId(undefined, mockJwtPayload, 1, 10);

      expect(result.data[0].status).toBe(DeviceStatusEnum.ONLINE);
      expect(result.pagination.totalItem).toBe(1);
    });
  });

  describe('getDeviceById', () => {
    it('throws NotFound when the device does not exist', async () => {
      mockQueryBuilder({ getOne: null });

      await expect(service.getDeviceById('dev-1', mockJwtPayload)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws Forbidden when a normal user is not the owner', async () => {
      const user: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.USER, id: '99' };
      mockQueryBuilder({ getOne: { ...mockDevice, user: mockSafeUser } });

      await expect(service.getDeviceById('dev-1', user)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('throws Forbidden when an admin does not manage the owner', async () => {
      const admin: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.ADMIN, id: '50' };
      mockQueryBuilder({ getOne: { ...mockDevice, user: mockSafeUser } });

      await expect(service.getDeviceById('dev-1', admin)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('returns the device with live status', async () => {
      mockQueryBuilder({
        getOne: { ...mockDevice, user: { ...mockSafeUser, parentId: '1' } },
      });
      (MqttPublish.deviceStatus as jest.Mock).mockImplementation((_e: unknown, reqId: string) => {
        setTimeout(() => service.handleStatusResponse(reqId, JSON.stringify({ 'token-1': true })), 0);
      });

      const result = await service.getDeviceById('dev-1', mockJwtPayload);

      expect(result.status).toBe(DeviceStatusEnum.ONLINE);
    });
  });

  describe('updateDevice', () => {
    it('rejects an empty payload', async () => {
      await expect(service.updateDevice('dev-1', {}, mockJwtPayload)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('updates the name, clears cache, and publishes update', async () => {
      cache.get.mockResolvedValue({ ...mockDevice });
      deviceRepository.update.mockResolvedValue({ affected: 1 });

      const result = await service.updateDevice('dev-1', { name: 'new' }, mockJwtPayload);

      expect(result.name).toBe('new');
      expect(deviceRepository.update).toHaveBeenCalledWith({ id: 'dev-1' }, expect.objectContaining({ name: 'new' }));
      expect(pipelineMock.del).toHaveBeenCalled();
      expect(redisService.publish).toHaveBeenCalled();
    });

    it('returns early without touching DB when nothing changes', async () => {
      cache.get.mockResolvedValue({ ...mockDevice });

      const result = await service.updateDevice('dev-1', { name: mockDevice.name }, mockJwtPayload);

      expect(result).toEqual(mockDevice);
      expect(deviceRepository.update).not.toHaveBeenCalled();
      expect(redisService.publish).not.toHaveBeenCalled();
    });

    it('publishes owner change and clears owner cache when userId changes', async () => {
      cache.get.mockResolvedValue({ ...mockDevice });
      userService.validateManagerAndGet.mockResolvedValue(mockSafeUser);
      deviceRepository.update.mockResolvedValue({ affected: 1 });

      await service.updateDevice('dev-1', { userId: '3' }, mockJwtPayload);

      expect(redisService.publish).toHaveBeenCalledTimes(2);
      expect(redisService.publish).toHaveBeenCalledWith(expect.any(String), expect.stringContaining('dev-1'));
    });
  });

  describe('deleteDevice', () => {
    it('rejects when softDelete affects no rows', async () => {
      cache.get.mockResolvedValue({ ...mockDevice });
      deviceRepository.softDelete.mockResolvedValue({ affected: 0 });

      await expect(service.deleteDevice(mockJwtPayload, 'dev-1')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('soft deletes, clears cache, and publishes update', async () => {
      cache.get.mockResolvedValue({ ...mockDevice });
      deviceRepository.softDelete.mockResolvedValue({ affected: 1 });

      await service.deleteDevice(mockJwtPayload, 'dev-1');

      expect(deviceRepository.softDelete).toHaveBeenCalledWith({ id: 'dev-1' });
      expect(pipelineMock.del).toHaveBeenCalled();
      expect(redisService.publish).toHaveBeenCalled();
    });
  });

  describe('validateDeviceOwnership', () => {
    it('allows the device owner', async () => {
      cache.get.mockResolvedValue({ ...mockDevice, userId: mockJwtPayload.id });

      const result = await service.validateDeviceOwnership('dev-1', mockJwtPayload);

      expect(result).toBeDefined();
    });

    it('allows super admin', async () => {
      cache.get.mockResolvedValue({ ...mockDevice, userId: '999' });

      const result = await service.validateDeviceOwnership('dev-1', mockJwtPayload);

      expect(result).toBeDefined();
    });

    it('forbids a normal user who is not the owner', async () => {
      const user: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.USER, id: '99' };
      cache.get.mockResolvedValue({ ...mockDevice });

      await expect(service.validateDeviceOwnership('dev-1', user)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('forbids an admin who does not manage the owner', async () => {
      const admin: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.ADMIN, id: '50' };
      cache.get.mockResolvedValue({ ...mockDevice });
      userService.validateAndGetUser.mockResolvedValue({ ...mockSafeUser, parentId: 'other' });

      await expect(service.validateDeviceOwnership('dev-1', admin)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('allows an admin who manages the owner', async () => {
      const admin: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.ADMIN, id: '1' };
      cache.get.mockResolvedValue({ ...mockDevice });
      userService.validateAndGetUser.mockResolvedValue({ ...mockSafeUser, parentId: '1' });

      const result = await service.validateDeviceOwnership('dev-1', admin);

      expect(result).toBeDefined();
    });
  });

  describe('isDeviceOwner', () => {
    it('returns true when local cache has the device', async () => {
      cache.get.mockResolvedValue(['dev-1']);

      const result = await service.isDeviceOwner('dev-1', mockJwtPayload);

      expect(result).toBe(true);
      expect(redisService.redisClient.getex).not.toHaveBeenCalled();
    });

    it('returns true when redis cache has the device', async () => {
      cache.get.mockResolvedValue(null);
      redisService.redisClient.getex.mockResolvedValue(JSON.stringify(['dev-1']));

      const result = await service.isDeviceOwner('dev-1', mockJwtPayload);

      expect(result).toBe(true);
      expect(cache.set).toHaveBeenCalled();
    });

    it('loads from DB and caches when no cache exists', async () => {
      cache.get.mockResolvedValue(null);
      redisService.redisClient.getex.mockResolvedValue(null);
      const chain = mockQueryBuilder({ getMany: [{ id: 'dev-1' }] });

      const result = await service.isDeviceOwner('dev-1', mockJwtPayload);

      expect(result).toBe(true);
      expect(chain.select).toHaveBeenCalledWith('d.id');
      expect(redisService.set).toHaveBeenCalledWith(expect.any(String), ['dev-1'], 3600);
      expect(cache.set).toHaveBeenCalled();
    });

    it('returns false when the device belongs to someone else', async () => {
      cache.get.mockResolvedValue(null);
      redisService.redisClient.getex.mockResolvedValue(null);
      mockQueryBuilder({ getMany: [{ id: 'dev-2' }] });

      const result = await service.isDeviceOwner('dev-1', mockJwtPayload);

      expect(result).toBe(false);
    });

    it('falls back to detailed validation when cached JSON is corrupt', async () => {
      cache.get.mockResolvedValue(null);
      redisService.redisClient.getex.mockResolvedValue('not-json');

      const result = await service.isDeviceOwner('dev-1', mockJwtPayload);

      expect(result).toBe(true);
    });
  });

  describe('cacheDeviceById', () => {
    it('throws NotFound when the device is missing', async () => {
      deviceRepository.findOne.mockResolvedValue(null);

      await expect(service.cacheDeviceById('dev-1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('writes the device hash and token→id link to redis', async () => {
      deviceRepository.findOne.mockResolvedValue(mockDevice);

      const result = await service.cacheDeviceById('dev-1');

      expect(result.id).toBe(mockDevice.id);
      expect(pipelineMock.hset).toHaveBeenCalled();
      expect(pipelineMock.expire).toHaveBeenCalled();
      expect(pipelineMock.setex).toHaveBeenCalled();
      expect(pipelineMock.exec).toHaveBeenCalled();
    });
  });

  describe('cacheDeviceByToken', () => {
    it('throws NotFound when the token is unknown', async () => {
      deviceRepository.findOne.mockResolvedValue(null);

      await expect(service.cacheDeviceByToken('token-x')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('writes the device hash and token→id link to redis', async () => {
      deviceRepository.findOne.mockResolvedValue(mockDevice);

      const result = await service.cacheDeviceByToken('token-1');

      expect(result.token).toBe('token-1');
      expect(pipelineMock.hset).toHaveBeenCalled();
      expect(pipelineMock.setex).toHaveBeenCalled();
    });
  });

  describe('getDeviceCacheByToken', () => {
    it('returns the local cache value when present', async () => {
      cache.get.mockResolvedValue({ ...mockDevice });

      const result = await service.getDeviceCacheByToken('token-1');

      expect(result).toEqual(mockDevice);
      expect(redisService.redisClient.getDeviceByToken).not.toHaveBeenCalled();
    });

    it('reads from redis lua result, re-caches, and returns it', async () => {
      cache.get.mockResolvedValue(null);
      const arr = ['id', 'dev-1', 'userId', '2', 'token', 'token-1', 'name', 'n', 'status', 'OFFLINE'];
      redisService.redisClient.getDeviceByToken.mockResolvedValue(arr);
      deviceRepository.findOne.mockResolvedValue(mockDevice);

      const result = await service.getDeviceCacheByToken('token-1');

      expect(result).toEqual(
        expect.objectContaining({
          id: 'dev-1',
          userId: '2',
          token: 'token-1',
          name: 'n',
          status: 'OFFLINE',
        }),
      );
      expect(cache.set).toHaveBeenCalled();
    });

    it('falls back to DB when redis has nothing', async () => {
      cache.get.mockResolvedValue(null);
      redisService.redisClient.getDeviceByToken.mockResolvedValue(null);
      deviceRepository.findOne.mockResolvedValue(mockDevice);

      const result = await service.getDeviceCacheByToken('token-1');

      expect(result).toEqual(mockDevice);
      expect(cache.set).toHaveBeenCalled();
    });
  });

  describe('getDeviceCacheById', () => {
    it('returns the local cache value when present', async () => {
      cache.get.mockResolvedValue({ ...mockDevice });

      const result = await service.getDeviceCacheById('dev-1');

      expect(result).toEqual(mockDevice);
      expect(redisService.hgetallEx).not.toHaveBeenCalled();
    });

    it('returns data from redis hash when present', async () => {
      cache.get.mockResolvedValue(null);
      redisService.hgetallEx.mockResolvedValue({ ...mockDevice });

      const result = await service.getDeviceCacheById('dev-1');

      expect(result).toEqual(expect.objectContaining({ id: 'dev-1', token: 'token-1' }));
      expect(cache.set).toHaveBeenCalled();
    });

    it('falls back to DB when the redis hash is empty', async () => {
      cache.get.mockResolvedValue(null);
      redisService.hgetallEx.mockResolvedValue({});
      deviceRepository.findOne.mockResolvedValue(mockDevice);

      const result = await service.getDeviceCacheById('dev-1');

      expect(result).toEqual(mockDevice);
      expect(cache.set).toHaveBeenCalled();
    });
  });

  describe('getStatusByToken', () => {
    it('returns ONLINE when the device reports truthy', async () => {
      (MqttPublish.deviceStatus as jest.Mock).mockImplementation((_e: unknown, reqId: string) => {
        setTimeout(() => service.handleStatusResponse(reqId, JSON.stringify({ 'token-1': true })), 0);
      });

      await expect(service.getStatusByToken('token-1')).resolves.toBe(DeviceStatusEnum.ONLINE);
    });

    it('returns OFFLINE when the device reports nothing', async () => {
      (MqttPublish.deviceStatus as jest.Mock).mockImplementation((_e: unknown, reqId: string) => {
        setTimeout(() => service.handleStatusResponse(reqId, JSON.stringify({})), 0);
      });

      await expect(service.getStatusByToken('token-1')).resolves.toBe(DeviceStatusEnum.OFFLINE);
    });
  });

  describe('getStatusMultiDevices', () => {
    it('resolves with the parsed MQTT payload', async () => {
      (MqttPublish.deviceStatus as jest.Mock).mockImplementation((_e: unknown, reqId: string) => {
        setTimeout(() => service.handleStatusResponse(reqId, JSON.stringify({ 'token-1': true })), 0);
      });

      const result = await service.getStatusMultiDevices(['token-1']);

      expect(result).toEqual({ 'token-1': true });
    });

    it('rejects with RequestTimeoutException after 3s', async () => {
      jest.useFakeTimers();
      (MqttPublish.deviceStatus as jest.Mock).mockImplementation(() => {});

      const promise = service.getStatusMultiDevices(['token-1']);
      jest.advanceTimersByTime(3100);

      await expect(promise).rejects.toBeInstanceOf(RequestTimeoutException);
      jest.useRealTimers();
    });
  });

  describe('getDeviceOwners', () => {
    it('returns [superAdminId] for a device owned by the super admin', async () => {
      cache.get.mockResolvedValue({
        ...mockDevice,
        userId: '1',
        userRole: UserRoleEnum.SUPER_ADMIN,
        userParentId: null,
      });

      await expect(service.getDeviceOwners('dev-1')).resolves.toEqual(['1']);
    });

    it('returns [userId, superAdminId] when the owner has no parent', async () => {
      cache.get.mockResolvedValue({
        ...mockDevice,
        userId: '2',
        userRole: UserRoleEnum.USER,
        userParentId: null,
      });

      await expect(service.getDeviceOwners('dev-1')).resolves.toEqual(['2', '1']);
    });

    it('returns [userId, parentId, superAdminId] for a user-role owner with parent', async () => {
      cache.get.mockResolvedValue({
        ...mockDevice,
        userId: '2',
        userRole: UserRoleEnum.USER,
        userParentId: '1',
      });

      await expect(service.getDeviceOwners('dev-1')).resolves.toEqual(['2', '1', '1']);
    });

    it('returns [userId, superAdminId] for an admin-role owner', async () => {
      cache.get.mockResolvedValue({
        ...mockDevice,
        userId: '3',
        userRole: UserRoleEnum.ADMIN,
        userParentId: '1',
      });

      await expect(service.getDeviceOwners('dev-1')).resolves.toEqual(['3', '1']);
    });

    it('hydrates role/parentId from user service when missing and persists to redis', async () => {
      cache.get.mockResolvedValue({ ...mockDevice, userId: '2' });
      userService.validateAndGetUser.mockResolvedValue({
        ...mockSafeUser,
        role: UserRoleEnum.USER,
        parentId: '1',
      });

      const result = await service.getDeviceOwners('dev-1');

      expect(userService.validateAndGetUser).toHaveBeenCalledWith('2');
      expect(redisService.redisClient.hset).toHaveBeenCalled();
      expect(result).toEqual(['2', '1', '1']);
    });
  });
});
