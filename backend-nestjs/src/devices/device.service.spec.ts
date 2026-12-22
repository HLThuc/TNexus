import { JwtPayload } from '@/auth/constants/auth.data';
import { CacheService } from '@/local-cache/local-cache.service';
import { RedisService } from '@/redis/redis.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { singleFlightLock, SingleFliKeys } from '@/shared/utils/distributed-lock.util';
import { LocalCacheKey } from '@/shared/utils/local-cache-key.util';
import { MqttPublish } from '@/shared/utils/mqtt.util';
import { RedisChannel, RedisKey } from '@/shared/utils/redis-key.util';
import { UserRoleEnum, UserStatusEnum } from '@/users/constants/user.data';
import { UserService } from '@/users/user.service';
import { BadRequestException, ConflictException, NotFoundException, RequestTimeoutException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { DeviceData, DeviceStatusEnum } from './constants/device.data';
import { DeviceService } from './device.service';
import { Device } from './entities/device.entity';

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

jest.mock('@/shared/utils/mqtt.util', () => ({
  MqttPublish: { deviceStatus: jest.fn() },
}));

jest.mock('@/shared/utils/distributed-lock.util', () => ({
  singleFlightLock: jest.fn(),
  SingleFliKeys: {
    cacheDevcieById: jest.fn((id: string) => `sf:device:id:${id}`),
    cacheDevcieByToken: jest.fn((token: string) => `sf:device:token:${token}`),
  },
}));

type TxManager = {
  query: jest.Mock;
  count: jest.Mock;
  save: jest.Mock;
  findOne: jest.Mock;
};

type SubscribeMock = jest.Mock<
  Promise<{ unsubscribe: () => Promise<void> }>,
  [string, (channel: string, message: string) => Promise<void> | void]
>;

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
    subscribe: SubscribeMock;
    redisClient: {
      hset: jest.Mock;
      getex: jest.Mock;
      pipeline: jest.Mock;
      defineCommand: jest.Mock;
      getDeviceByToken: jest.Mock;
      setNewerDatetime: jest.Mock;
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

  const cachedDevice = (overrides: Partial<DeviceData> = {}): DeviceData => ({
    ...mockDevice,
    lastChange: '2024-01-01T00:00:00.000Z',
    ...overrides,
  });

  function cacheHasDevice(device: DeviceData = cachedDevice()): DeviceData {
    cache.get.mockResolvedValue(device);
    redisService.get.mockResolvedValue('2023-12-01T00:00:00.000Z');
    return device;
  }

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
      subscribe: jest
        .fn<
          Promise<{ unsubscribe: () => Promise<void> }>,
          [string, (channel: string, message: string) => Promise<void> | void]
        >()
        .mockResolvedValue({
          unsubscribe: jest.fn().mockResolvedValue(undefined),
        }),
      redisClient: {
        hset: jest.fn(),
        getex: jest.fn(),
        pipeline: jest.fn().mockReturnValue(pipelineMock),
        defineCommand: jest.fn(),
        getDeviceByToken: jest.fn(),
        setNewerDatetime: jest.fn().mockResolvedValue(1),
      },
    };

    configService = {
      get: jest.fn().mockImplementation((_k: string, d?: unknown) => d ?? 2),
    };

    eventEmitter = { emit: jest.fn() };

    userService = {
      validateAndGetUser: jest.fn(),
      validateManagerAndGet: jest.fn(),
      getSuperAdminId: jest.fn().mockReturnValue('1'),
    };

    dataSource = { transaction: jest.fn() };

    cache = { get: jest.fn(), set: jest.fn(), del: jest.fn() };

    // Pass-through implementation for singleFlightLock:
    // executes the callback and returns { status: 'ok', data }.
    (singleFlightLock as jest.Mock).mockImplementation(
      async (_redis: unknown, _key: string, cb: () => Promise<unknown>) => {
        const data = await cb();
        return { status: 'ok', data };
      },
    );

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
      softDelete: jest.fn().mockReturnThis(),
      returning: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ affected: 1, raw: [] }),
      getOne: jest.fn().mockResolvedValue(overrides.getOne),
      getMany: jest.fn().mockResolvedValue(overrides.getMany ?? []),
      getCount: jest.fn().mockResolvedValue(overrides.getCount ?? 0),
    };
    deviceRepository.createQueryBuilder.mockReturnValue(chain);
    return chain;
  }

  it('should be defined', () => expect(service).toBeDefined());

  describe('lifecycle', () => {
    it('registers defineCommand for the getDeviceByToken lua script', () => {
      expect(redisService.redisClient.defineCommand).toHaveBeenCalledWith(
        'getDeviceByToken',
        expect.objectContaining({ numberOfKeys: 1 }),
      );
    });

    it('registers a redis subscription for device-delete broadcasts', () => {
      expect(redisService.subscribe).toHaveBeenCalledWith(RedisChannel.DEVICE_UPDATE_DEL, expect.any(Function));
    });

    it('clears local caches when a device-delete broadcast arrives', async () => {
      const callback = redisService.subscribe.mock.calls[0][1];
      await callback(RedisChannel.DEVICE_UPDATE_DEL, JSON.stringify({ id: 'dev-1', token: 'token-1' }));
      expect(cache.del).toHaveBeenCalledWith(LocalCacheKey.cacheDeviceById('dev-1'));
      expect(cache.del).toHaveBeenCalledWith(LocalCacheKey.cacheDeviceByToken('token-1'));
    });

    it('ignores malformed broadcast messages without throwing', async () => {
      const callback = redisService.subscribe.mock.calls[0][1];
      await expect(callback(RedisChannel.DEVICE_UPDATE_DEL, 'not-json')).resolves.toBeUndefined();
      expect(cache.del).not.toHaveBeenCalled();
    });

    it('unsubscribes on application shutdown', async () => {
      const unsubscribe = jest.fn().mockResolvedValue(undefined);
      redisService.subscribe.mockResolvedValueOnce({ unsubscribe });
      await service.onApplicationBootstrap();
      await service.onApplicationShutdown();
      expect(unsubscribe).toHaveBeenCalled();
    });
  });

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

    it('acquires an advisory lock before counting devices for a normal user', async () => {
      const user: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.USER };
      deviceRepository.create.mockReturnValue({ ...mockDevice });
      const query = jest.fn().mockResolvedValue(undefined);
      mockTransaction({
        query,
        count: jest.fn().mockResolvedValue(0),
        save: jest.fn().mockResolvedValue({ ...mockDevice }),
        findOne: jest.fn().mockResolvedValue({ ...mockDevice }),
      });

      await service.createDevice({ name: 'device 1', userId: '1' }, user);

      expect(query).toHaveBeenCalledWith(expect.stringContaining('pg_advisory_xact_lock'), ['1']);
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

    it('scopes ADMIN query to the user and their children', async () => {
      const admin: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.ADMIN, id: '1' };
      const chain = mockQueryBuilder({ getCount: 0, getMany: [] });

      await service.getDeviceFromUserId(undefined, admin, 1, 10);

      expect(chain.innerJoin).toHaveBeenCalledWith('d.user', 'u');
      expect(chain.where).toHaveBeenCalledWith('u.id = :userId', { userId: '1' });
      expect(chain.orWhere).toHaveBeenCalledWith('u.parentId = :userId', { userId: '1' });
    });

    it('scopes USER query to the user only', async () => {
      const user: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.USER, id: '1' };
      const chain = mockQueryBuilder({ getCount: 0, getMany: [] });

      await service.getDeviceFromUserId(undefined, user, 1, 10);

      expect(chain.where).toHaveBeenCalledWith('d.userId = :userId', { userId: '1' });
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

    it('maps offline status when MQTT reports nothing', async () => {
      mockQueryBuilder({ getCount: 1, getMany: [{ ...mockDevice }] });
      (MqttPublish.deviceStatus as jest.Mock).mockImplementation((_e: unknown, reqId: string) => {
        setTimeout(() => service.handleStatusResponse(reqId, JSON.stringify({})), 0);
      });

      const result = await service.getDeviceFromUserId(undefined, mockJwtPayload, 1, 10);
      expect(result.data[0].status).toBe(DeviceStatusEnum.OFFLINE);
    });
  });

  describe('getDeviceById', () => {
    it('throws NotFound when the device does not exist', async () => {
      mockQueryBuilder({ getOne: null });
      await expect(service.getDeviceById('dev-1', mockJwtPayload)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws NotFound when the device has no user relation', async () => {
      mockQueryBuilder({ getOne: { ...mockDevice, user: null } });
      await expect(service.getDeviceById('dev-1', mockJwtPayload)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws NotFound when a normal user is not the owner', async () => {
      const user: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.USER, id: '99' };
      mockQueryBuilder({ getOne: { ...mockDevice, user: mockSafeUser } });
      await expect(service.getDeviceById('dev-1', user)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws NotFound when an admin does not manage the owner', async () => {
      const admin: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.ADMIN, id: '50' };
      mockQueryBuilder({ getOne: { ...mockDevice, user: mockSafeUser } });
      await expect(service.getDeviceById('dev-1', admin)).rejects.toBeInstanceOf(NotFoundException);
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

    it('allows an admin who manages the owner', async () => {
      const admin: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.ADMIN, id: '1' };
      mockQueryBuilder({
        getOne: { ...mockDevice, user: { ...mockSafeUser, parentId: '1' } },
      });
      (MqttPublish.deviceStatus as jest.Mock).mockImplementation((_e: unknown, reqId: string) => {
        setTimeout(() => service.handleStatusResponse(reqId, JSON.stringify({})), 0);
      });

      const result = await service.getDeviceById('dev-1', admin);
      expect(result.id).toBe('dev-1');
    });
  });

  describe('updateDevice', () => {
    it('rejects an empty payload', async () => {
      await expect(service.updateDevice('dev-1', {}, mockJwtPayload)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('updates the name, clears cache, and publishes update', async () => {
      cacheHasDevice();
      deviceRepository.update.mockResolvedValue({ affected: 1 });

      const result = await service.updateDevice('dev-1', { name: 'new' }, mockJwtPayload);

      expect(result.name).toBe('new');
      expect(deviceRepository.update).toHaveBeenCalledWith({ id: 'dev-1' }, expect.objectContaining({ name: 'new' }));
      expect(redisService.publish).toHaveBeenCalledWith(
        RedisChannel.DEVICE_UPDATE_DEL,
        JSON.stringify({ id: 'dev-1', token: 'token-1' }),
      );
      expect(redisService.redisClient.setNewerDatetime).toHaveBeenCalledWith(
        RedisKey.deviceChanged('dev-1'),
        expect.any(String),
        360,
      );
    });

    it('returns early without touching DB when nothing changes', async () => {
      cacheHasDevice();

      const result = await service.updateDevice('dev-1', { name: mockDevice.name }, mockJwtPayload);

      expect(result.name).toBe(mockDevice.name);
      expect(deviceRepository.update).not.toHaveBeenCalled();
      expect(redisService.publish).not.toHaveBeenCalled();
      expect(redisService.redisClient.setNewerDatetime).not.toHaveBeenCalled();
    });

    it('validates the new owner when userId changes', async () => {
      cacheHasDevice();
      userService.validateManagerAndGet.mockResolvedValue(mockSafeUser);
      deviceRepository.update.mockResolvedValue({ affected: 1 });

      await service.updateDevice('dev-1', { userId: '3' }, mockJwtPayload);

      expect(userService.validateManagerAndGet).toHaveBeenCalledWith(mockJwtPayload, '3');
    });

    it('clears both owner caches when userId changes and publishes once', async () => {
      cacheHasDevice();
      userService.validateManagerAndGet.mockResolvedValue(mockSafeUser);
      deviceRepository.update.mockResolvedValue({ affected: 1 });

      await service.updateDevice('dev-1', { userId: '3' }, mockJwtPayload);

      expect(redisService.publish).toHaveBeenCalledTimes(1);
      expect(pipelineMock.del).toHaveBeenCalledWith(RedisKey.deviceOwner('3'));
      expect(pipelineMock.del).toHaveBeenCalledWith(RedisKey.deviceOwner('2'));
    });

    it('does not clear owner caches when userId is unchanged', async () => {
      cacheHasDevice();
      deviceRepository.update.mockResolvedValue({ affected: 1 });

      await service.updateDevice('dev-1', { name: 'renamed' }, mockJwtPayload);

      expect(pipelineMock.del).not.toHaveBeenCalledWith(RedisKey.deviceOwner('2'));
    });
  });

  describe('deleteDevice', () => {
    it('rejects when softDelete affects no rows', async () => {
      cacheHasDevice();
      deviceRepository.createQueryBuilder.mockReturnValue({
        softDelete: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        returning: jest.fn().mockReturnThis(),
        execute: jest.fn().mockResolvedValue({ affected: 0, raw: [] }),
      });

      await expect(service.deleteDevice(mockJwtPayload, 'dev-1')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('soft deletes, clears cache, publishes update, and records change timestamp', async () => {
      cacheHasDevice();
      const deletedAt = new Date('2024-06-01T00:00:00Z');
      deviceRepository.createQueryBuilder.mockReturnValue({
        softDelete: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        returning: jest.fn().mockReturnThis(),
        execute: jest.fn().mockResolvedValue({ affected: 1, raw: [{ deleted_at: deletedAt }] }),
      });

      await service.deleteDevice(mockJwtPayload, 'dev-1');

      expect(redisService.publish).toHaveBeenCalledWith(
        RedisChannel.DEVICE_UPDATE_DEL,
        JSON.stringify({ id: 'dev-1', token: 'token-1' }),
      );
      expect(redisService.redisClient.setNewerDatetime).toHaveBeenCalledWith(
        RedisKey.deviceChanged('dev-1'),
        deletedAt.toISOString(),
        360,
      );
    });
  });

  describe('validateDeviceOwnership', () => {
    it('allows the device owner', async () => {
      cacheHasDevice(cachedDevice({ userId: mockJwtPayload.id }));
      await expect(service.validateDeviceOwnership('dev-1', mockJwtPayload)).resolves.toBeDefined();
    });

    it('allows super admin', async () => {
      cacheHasDevice(cachedDevice({ userId: '999' }));
      await expect(service.validateDeviceOwnership('dev-1', mockJwtPayload)).resolves.toBeDefined();
    });

    it('forbids a normal user who is not the owner', async () => {
      const user: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.USER, id: '99' };
      cacheHasDevice();
      await expect(service.validateDeviceOwnership('dev-1', user)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('forbids an admin who does not manage the owner', async () => {
      const admin: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.ADMIN, id: '50' };
      cacheHasDevice();
      userService.validateAndGetUser.mockResolvedValue({ ...mockSafeUser, parentId: 'other' });

      await expect(service.validateDeviceOwnership('dev-1', admin)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('allows an admin who manages the owner', async () => {
      const admin: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.ADMIN, id: '1' };
      cacheHasDevice();
      userService.validateAndGetUser.mockResolvedValue({ ...mockSafeUser, parentId: '1' });

      await expect(service.validateDeviceOwnership('dev-1', admin)).resolves.toBeDefined();
    });
  });

  describe('getDeviceCacheByToken', () => {
    it('returns the local cache value when present', async () => {
      cacheHasDevice();

      const result = await service.getDeviceCacheByToken('token-1');

      expect(result).toEqual(expect.objectContaining(mockDevice));
      expect(redisService.redisClient.getDeviceByToken).not.toHaveBeenCalled();
      expect(singleFlightLock).not.toHaveBeenCalled();
    });

    it('reads from redis lua result, re-caches, and returns it', async () => {
      cache.get.mockResolvedValue(undefined);
      redisService.get.mockResolvedValue(null);
      redisService.redisClient.getDeviceByToken.mockResolvedValue([
        'id',
        'dev-1',
        'userId',
        '2',
        'token',
        'token-1',
        'name',
        'n',
        'status',
        'OFFLINE',
      ]);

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
      expect(cache.set).toHaveBeenCalledWith(LocalCacheKey.cacheDeviceByToken('token-1'), expect.any(Object), 60_000);
      expect(singleFlightLock).not.toHaveBeenCalled();
    });

    it('falls back to DB and caches the device when redis has nothing', async () => {
      cache.get.mockResolvedValue(undefined);
      redisService.get.mockResolvedValue(null);
      redisService.redisClient.getDeviceByToken.mockResolvedValue(null);
      deviceRepository.findOne.mockResolvedValue({
        ...mockDevice,
        updatedAt: null,
        deletedAt: null,
      });

      const result = await service.getDeviceCacheByToken('token-1');

      expect(result).toEqual(expect.objectContaining({ id: 'dev-1', token: 'token-1', lastChange: null }));
      expect(cache.set).toHaveBeenCalled();
      expect(pipelineMock.hset).toHaveBeenCalledWith(RedisKey.cacheDeviceById('dev-1'), expect.any(Object));
      expect(pipelineMock.setex).toHaveBeenCalledWith(
        RedisKey.cacheDeviceByToken('token-1'),
        300,
        RedisKey.cacheDeviceById('dev-1'),
      );
    });

    it('uses single-flight lock keyed by token when falling back to DB', async () => {
      cache.get.mockResolvedValue(undefined);
      redisService.get.mockResolvedValue(null);
      redisService.redisClient.getDeviceByToken.mockResolvedValue(null);
      deviceRepository.findOne.mockResolvedValue({
        ...mockDevice,
        updatedAt: null,
        deletedAt: null,
      });

      await service.getDeviceCacheByToken('token-1');

      expect(singleFlightLock).toHaveBeenCalledWith(
        redisService,
        SingleFliKeys.cacheDevcieByToken('token-1'),
        expect.any(Function),
      );
    });

    it('throws NotFound when the token is unknown and the DB has no match', async () => {
      cache.get.mockResolvedValue(undefined);
      redisService.get.mockResolvedValue(null);
      redisService.redisClient.getDeviceByToken.mockResolvedValue(null);
      deviceRepository.findOne.mockResolvedValue(null);

      await expect(service.getDeviceCacheByToken('token-x')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws BadRequestException when single-flight lock fails for token lookup', async () => {
      cache.get.mockResolvedValue(undefined);
      redisService.get.mockResolvedValue(null);
      redisService.redisClient.getDeviceByToken.mockResolvedValue(null);
      (singleFlightLock as jest.Mock).mockResolvedValueOnce({
        status: 'error',
        error: 'lock timeout',
      });

      await expect(service.getDeviceCacheByToken('token-1')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects stale cached data with ConflictException', async () => {
      cacheHasDevice();
      redisService.get.mockResolvedValue('2024-06-01T00:00:00.000Z');

      await expect(service.getDeviceCacheByToken('token-1')).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('getDeviceCacheById', () => {
    it('returns the local cache value when present', async () => {
      cacheHasDevice();

      const result = await service.getDeviceCacheById('dev-1');

      expect(result).toEqual(expect.objectContaining(mockDevice));
      expect(redisService.hgetallEx).not.toHaveBeenCalled();
      expect(singleFlightLock).not.toHaveBeenCalled();
    });

    it('returns data from redis hash when present', async () => {
      cache.get.mockResolvedValue(undefined);
      redisService.get.mockResolvedValue(null);
      redisService.hgetallEx.mockResolvedValue({ ...mockDevice });

      const result = await service.getDeviceCacheById('dev-1');

      expect(result).toEqual(expect.objectContaining({ id: 'dev-1', token: 'token-1' }));
      expect(cache.set).toHaveBeenCalledWith(LocalCacheKey.cacheDeviceById('dev-1'), expect.any(Object), 60_000);
      expect(singleFlightLock).not.toHaveBeenCalled();
    });

    it('falls back to DB and caches the device when the redis hash is empty', async () => {
      cache.get.mockResolvedValue(undefined);
      redisService.get.mockResolvedValue(null);
      redisService.hgetallEx.mockResolvedValue({});
      deviceRepository.findOne.mockResolvedValue({
        ...mockDevice,
        updatedAt: null,
        deletedAt: null,
      });

      const result = await service.getDeviceCacheById('dev-1');

      expect(result).toEqual(expect.objectContaining({ id: 'dev-1', token: 'token-1', lastChange: null }));
      expect(cache.set).toHaveBeenCalled();
      expect(pipelineMock.hset).toHaveBeenCalledWith(RedisKey.cacheDeviceById('dev-1'), expect.any(Object));
      expect(pipelineMock.expire).toHaveBeenCalledWith(RedisKey.cacheDeviceById('dev-1'), 300);
      expect(pipelineMock.setex).toHaveBeenCalledWith(
        RedisKey.cacheDeviceByToken('token-1'),
        300,
        RedisKey.cacheDeviceById('dev-1'),
      );
    });

    it('uses single-flight lock keyed by device id when falling back to DB', async () => {
      cache.get.mockResolvedValue(undefined);
      redisService.get.mockResolvedValue(null);
      redisService.hgetallEx.mockResolvedValue({});
      deviceRepository.findOne.mockResolvedValue({
        ...mockDevice,
        updatedAt: null,
        deletedAt: null,
      });

      await service.getDeviceCacheById('dev-1');

      expect(singleFlightLock).toHaveBeenCalledWith(
        redisService,
        SingleFliKeys.cacheDevcieById('dev-1'),
        expect.any(Function),
      );
    });

    it('throws NotFound when the device is not in cache and not in the DB', async () => {
      cache.get.mockResolvedValue(undefined);
      redisService.get.mockResolvedValue(null);
      redisService.hgetallEx.mockResolvedValue({});
      deviceRepository.findOne.mockResolvedValue(null);

      await expect(service.getDeviceCacheById('dev-1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws BadRequestException when single-flight lock fails for id lookup', async () => {
      cache.get.mockResolvedValue(undefined);
      redisService.get.mockResolvedValue(null);
      redisService.hgetallEx.mockResolvedValue({});
      (singleFlightLock as jest.Mock).mockResolvedValueOnce({
        status: 'error',
        error: 'lock timeout',
      });

      await expect(service.getDeviceCacheById('dev-1')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('derives lastChange from updatedAt when the device is not deleted', async () => {
      cache.get.mockResolvedValue(undefined);
      redisService.get.mockResolvedValue(null);
      redisService.hgetallEx.mockResolvedValue({});
      const updatedAt = new Date('2024-01-01T00:00:00Z');
      deviceRepository.findOne.mockResolvedValue({
        ...mockDevice,
        updatedAt,
        deletedAt: null,
      });

      const result = await service.getDeviceCacheById('dev-1');

      expect(result.lastChange).toEqual(updatedAt.toISOString());
    });

    it('prefers deletedAt over updatedAt for lastChange', async () => {
      cache.get.mockResolvedValue(undefined);
      redisService.get.mockResolvedValue(null);
      redisService.hgetallEx.mockResolvedValue({});
      const updatedAt = new Date('2024-01-01T00:00:00Z');
      const deletedAt = new Date('2024-06-01T00:00:00Z');
      deviceRepository.findOne.mockResolvedValue({
        ...mockDevice,
        updatedAt,
        deletedAt,
      });

      const result = await service.getDeviceCacheById('dev-1');

      expect(result.lastChange).toEqual(deletedAt.toISOString());
    });

    it('rejects stale cached data with ConflictException', async () => {
      cacheHasDevice();
      redisService.get.mockResolvedValue('2024-06-01T00:00:00.000Z');

      await expect(service.getDeviceCacheById('dev-1')).rejects.toBeInstanceOf(ConflictException);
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

    it('throws RequestTimeoutException after 3s', async () => {
      jest.useFakeTimers();
      (MqttPublish.deviceStatus as jest.Mock).mockImplementation(() => {});
      const promise = service.getStatusByToken('token-1');
      jest.advanceTimersByTime(3100);
      await expect(promise).rejects.toBeInstanceOf(RequestTimeoutException);
      jest.useRealTimers();
    });
  });

  describe('getStatusById', () => {
    it('loads the device then fetches its status by token', async () => {
      cacheHasDevice();
      (MqttPublish.deviceStatus as jest.Mock).mockImplementation((_e: unknown, reqId: string) => {
        setTimeout(() => service.handleStatusResponse(reqId, JSON.stringify({ 'token-1': true })), 0);
      });
      await expect(service.getStatusById('dev-1')).resolves.toBe(DeviceStatusEnum.ONLINE);
    });
  });

  describe('getStatusMultiDevices', () => {
    it('resolves with the parsed MQTT payload', async () => {
      (MqttPublish.deviceStatus as jest.Mock).mockImplementation((_e: unknown, reqId: string) => {
        setTimeout(() => service.handleStatusResponse(reqId, JSON.stringify({ 'token-1': true })), 0);
      });
      await expect(service.getStatusMultiDevices(['token-1'])).resolves.toEqual({
        'token-1': true,
      });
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

  describe('handleStatusResponse', () => {
    it('ignores unknown request ids', () => {
      expect(() => service.handleStatusResponse('999', '{}')).not.toThrow();
    });

    it('logs and ignores non-object payloads', () => {
      jest.useFakeTimers();
      (MqttPublish.deviceStatus as jest.Mock).mockImplementation(() => {});
      const promise = service.getStatusMultiDevices(['token-1']);
      const reqId = ((MqttPublish.deviceStatus as jest.Mock).mock.calls[0] as string[])[1];
      service.handleStatusResponse(reqId, '[]');
      jest.advanceTimersByTime(3100);
      void expect(promise).rejects.toBeInstanceOf(RequestTimeoutException);
      jest.useRealTimers();
    });
  });

  describe('getDeviceOwners', () => {
    it('returns [superAdminId] for a device owned by the super admin', async () => {
      cacheHasDevice(cachedDevice({ userId: '1', userRole: UserRoleEnum.SUPER_ADMIN, userParentId: null }));
      await expect(service.getDeviceOwners('dev-1')).resolves.toEqual(['1']);
    });

    it('returns [userId, superAdminId] when the owner has no parent', async () => {
      cacheHasDevice(cachedDevice({ userId: '2', userRole: UserRoleEnum.USER, userParentId: null }));
      await expect(service.getDeviceOwners('dev-1')).resolves.toEqual(['2', '1']);
    });

    it('returns [userId, parentId, superAdminId] for a user-role owner with parent', async () => {
      cacheHasDevice(cachedDevice({ userId: '2', userRole: UserRoleEnum.USER, userParentId: '1' }));
      await expect(service.getDeviceOwners('dev-1')).resolves.toEqual(['2', '1', '1']);
    });

    it('returns [userId, superAdminId] for an admin-role owner', async () => {
      cacheHasDevice(cachedDevice({ userId: '3', userRole: UserRoleEnum.ADMIN, userParentId: '1' }));
      await expect(service.getDeviceOwners('dev-1')).resolves.toEqual(['3', '1']);
    });

    it('hydrates role/parentId from user service when missing and persists to redis', async () => {
      cacheHasDevice(cachedDevice({ userId: '2' }));
      userService.validateAndGetUser.mockResolvedValue({
        ...mockSafeUser,
        role: UserRoleEnum.USER,
        parentId: '1',
      });

      const result = await service.getDeviceOwners('dev-1');

      expect(userService.validateAndGetUser).toHaveBeenCalledWith('2');
      expect(redisService.redisClient.hset).toHaveBeenCalledWith(RedisKey.cacheDeviceById('dev-1'), {
        userParentId: '1',
        userRole: UserRoleEnum.USER,
      });
      expect(result).toEqual(['2', '1', '1']);
    });

    it('throws InternalServerErrorException when owner cannot be resolved', async () => {
      cacheHasDevice(cachedDevice({ userId: '3', userRole: UserRoleEnum.SUPER_ADMIN, userParentId: '1' }));
      await expect(service.getDeviceOwners('dev-1')).rejects.toThrow(ExceptionMessages.INVALID_DEVICE_OWNER);
    });
  });
});
