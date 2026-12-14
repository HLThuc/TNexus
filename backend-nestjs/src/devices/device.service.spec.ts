import { JwtPayload } from '@/auth/constants/auth.data';
import { RedisService } from '@/redis/redis.service';
import { UserRoleEnum, UserStatusEnum } from '@/users/constants/user.data';
import { UserService } from '@/users/user.service';
import { BadRequestException, ForbiddenException, NotFoundException, RequestTimeoutException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateDeviceData, DeviceStatusEnum } from './constants/device.data';
import { DeviceService } from './device.service';
import { Device } from './entities/device.entity';

jest.mock('@/shared/utils/mqtt.util', () => ({
  MqttPublish: {
    deviceStatus: jest.fn(),
  },
}));

import { RedisPipelineMock, RedisServiceMock } from '@/redis/constants/redis.data.mock';
import { MockTransactionManager } from '@/shared/data/common.data.mock';
import { MqttPublish } from '@/shared/utils/mqtt.util';

type MockTransaction = MockTransactionManager & {
  findOne: jest.Mock;
};

describe('DeviceService', () => {
  let service: DeviceService;
  let deviceRepository: {
    findOne: jest.Mock;
    createQueryBuilder: jest.Mock;
    exists: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    softDelete: jest.Mock;
    count: jest.Mock;
  };
  let redisService: RedisServiceMock & {
    redisClient: {
      hdel: jest.Mock<Promise<unknown>, [string, ...string[]]>;
      eval: jest.Mock<Promise<unknown>, [string, number, ...unknown[]]>;
      hset: jest.Mock<Promise<unknown>, [string, Record<string, unknown>]>;
      getex: jest.Mock<Promise<unknown>, [string, string, number]>;
      hgetall: jest.Mock<Promise<Record<string, unknown>>, [string]>;
      expiretime: jest.Mock<Promise<number>, [string]>;
      pipeline: jest.Mock<RedisPipelineMock, []>;
      defineCommand: jest.Mock<void, [string, { lua: string; numberOfKeys: number }]>;
      getDeviceByToken: jest.Mock<Promise<string[] | null>, [string, string]>;
    };
  };
  let configService: { get: jest.Mock; getOrThrow: jest.Mock };
  let eventEmitter: { emit: jest.Mock };
  let userService: {
    validateAndGetUser: jest.Mock;
    validateUserManager: jest.Mock;
    validateManagerAndGet: jest.Mock;
    getSuperAdminId: jest.Mock;
  };
  let dataSource: { transaction: jest.Mock };
  let module: TestingModule;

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
    const pipelineMock = {
      del: jest.fn().mockReturnThis(),
      hset: jest.fn().mockReturnThis(),
      hexpire: jest.fn().mockReturnThis(),
      expire: jest.fn().mockReturnThis(),
      setex: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
      lrange: jest.fn<RedisPipelineMock, [string, number, number]>(),
      ltrim: jest.fn<RedisPipelineMock, [string, number, number]>(),
    };

    deviceRepository = {
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(),
      exists: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      update: jest.fn(),
      softDelete: jest.fn(),
      count: jest.fn(),
    };
    redisService = {
      get: jest.fn<Promise<string | null>, [string]>(),
      set: jest.fn<Promise<unknown>, [string, string, ...unknown[]]>(),
      del: jest.fn<Promise<unknown>, [string]>(),
      hgetex: jest.fn<Promise<unknown>, [string, string, number]>(),
      hsetex: jest.fn<Promise<unknown>, [string, string, number, Record<string, unknown>]>(),
      hgetallEx: jest.fn<Promise<Record<string, unknown>>, [string, number]>(),
      redisClient: {
        hdel: jest.fn<Promise<unknown>, [string, ...string[]]>(),
        eval: jest.fn<Promise<unknown>, [string, number, ...unknown[]]>(),
        hset: jest.fn<Promise<unknown>, [string, Record<string, unknown>]>(),
        getex: jest.fn<Promise<unknown>, [string, string, number]>(),
        hgetall: jest.fn<Promise<Record<string, unknown>>, [string]>(),
        expiretime: jest.fn<Promise<number>, [string]>(),
        pipeline: jest.fn<RedisPipelineMock, []>().mockReturnValue(pipelineMock),
        defineCommand: jest.fn<void, [string, { lua: string; numberOfKeys: number }]>(),
        getDeviceByToken: jest.fn<Promise<string[] | null>, [string, string]>(),
      },
      publish: jest.fn<Promise<unknown>, [string, string]>(),
    };

    configService = {
      get: jest.fn().mockImplementation((key: string, defaultValue?: unknown) => {
        if (key === 'NORMAL_USER_MAX_DEVICE') return defaultValue ?? 2;
        if (key === 'SADMIN_TOKEN_RESET_PASSWORD_TTL') return defaultValue ?? 900;
        return defaultValue;
      }),
      getOrThrow: jest.fn().mockReturnValue('http://localhost:3000'),
    };

    eventEmitter = { emit: jest.fn() };

    userService = {
      validateAndGetUser: jest.fn(),
      validateUserManager: jest.fn(),
      validateManagerAndGet: jest.fn(),
      getSuperAdminId: jest.fn().mockReturnValue('1'),
    };

    dataSource = {
      transaction: jest.fn<
        Promise<{ id: string; name: string; status: DeviceStatusEnum; token: string; userId: string }>,
        [
          (
            manager: MockTransaction,
          ) => Promise<{ id: string; name: string; status: DeviceStatusEnum; token: string; userId: string }>,
        ]
      >(),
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
      ],
    }).compile();

    service = module.get<DeviceService>(DeviceService);
    service.onApplicationBootstrap();
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
  });

  function mockQueryBuilder(overrides: {
    getRawOne?: unknown;
    getOne?: unknown;
    getMany?: unknown;
    getCount?: unknown;
  }) {
    const chain = {
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      orWhere: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      withDeleted: jest.fn().mockReturnThis(),
      getRawOne: jest.fn().mockResolvedValue(overrides.getRawOne),
      getOne: jest.fn().mockResolvedValue(overrides.getOne),
      getMany: jest.fn().mockResolvedValue(overrides.getMany ?? []),
      getCount: jest.fn().mockResolvedValue(overrides.getCount ?? 0),
    };
    deviceRepository.createQueryBuilder.mockReturnValue(chain);
    return chain;
  }

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('onApplicationBootstrap', () => {
    it('should load config values and define lua command', () => {
      service.onApplicationBootstrap();
      expect(configService.get).toHaveBeenCalledWith('NORMAL_USER_MAX_DEVICE', 2);
      expect(redisService.redisClient.defineCommand).toHaveBeenCalledWith(
        'getDeviceByToken',
        expect.objectContaining({ numberOfKeys: 1 }),
      );
    });
  });

  describe('createDevice', () => {
    it('should create device for current user (super admin)', async () => {
      const payload: CreateDeviceData = { name: 'device 1', userId: '1' };
      const created = { ...mockDevice, userId: mockJwtPayload.id };
      deviceRepository.create.mockReturnValue(created);
      dataSource.transaction.mockImplementation(
        async (cb: (manager: MockTransaction) => Promise<unknown>): Promise<unknown> => {
          const manager: MockTransaction = {
            query: jest.fn().mockResolvedValue(undefined),
            count: jest.fn().mockResolvedValue(0),
            save: jest.fn().mockResolvedValue(created),
            findOne: jest.fn().mockResolvedValue(created),
            createQueryBuilder: jest.fn(),
            update: jest.fn(),
          };
          return cb(manager);
        },
      );

      const result = await service.createDevice(payload, mockJwtPayload);
      expect(result).toEqual({
        id: created.id,
        name: created.name,
        status: created.status,
        token: created.token,
        userId: created.userId,
      });
    });

    it('should validate manager when creating device for another user', async () => {
      const payload: CreateDeviceData = { name: 'device 1', userId: '2' };
      const adminPayload: JwtPayload = {
        ...mockJwtPayload,
        role: UserRoleEnum.ADMIN,
      };
      userService.validateUserManager.mockResolvedValue(true);
      const created = { ...mockDevice };
      deviceRepository.create.mockReturnValue(created);
      dataSource.transaction.mockImplementation(
        async (cb: (manager: MockTransaction) => Promise<unknown>): Promise<unknown> => {
          const manager = {
            query: jest.fn(),
            count: jest.fn(),
            save: jest.fn().mockResolvedValue(created),
            findOne: jest.fn().mockResolvedValue(created),
            update: jest.fn(),
            createQueryBuilder: jest.fn(),
          };
          return cb(manager);
        },
      );

      await service.createDevice(payload, adminPayload);
      expect(userService.validateUserManager).toHaveBeenCalledWith(adminPayload, '2');
    });

    it('should throw when normal user reaches max device limit', async () => {
      const payload: CreateDeviceData = { name: 'device 1', userId: '1' };
      const userPayload: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.USER };
      const created = { ...mockDevice };
      deviceRepository.create.mockReturnValue(created);
      dataSource.transaction.mockImplementation(
        async (cb: (manager: MockTransaction) => Promise<unknown>): Promise<unknown> => {
          const manager = {
            query: jest.fn().mockResolvedValue(undefined),
            count: jest.fn().mockResolvedValue(2),
            save: jest.fn(),
            findOne: jest.fn(),
            update: jest.fn(),
            createQueryBuilder: jest.fn(),
          };
          return cb(manager);
        },
      );

      await expect(service.createDevice(payload, userPayload)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('should throw when transaction returns null', async () => {
      const payload: CreateDeviceData = { name: 'device 1', userId: '1' };
      deviceRepository.create.mockReturnValue({});
      dataSource.transaction.mockImplementation(
        async (cb: (manager: MockTransaction) => Promise<unknown>): Promise<unknown> => {
          const manager = {
            query: jest.fn(),
            count: jest.fn(),
            save: jest.fn().mockResolvedValue({ id: 'x' }),
            findOne: jest.fn().mockResolvedValue(null),
            update: jest.fn(),
            createQueryBuilder: jest.fn(),
          };
          return cb(manager);
        },
      );

      await expect(service.createDevice(payload, mockJwtPayload)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('getDeviceFromUserId', () => {
    it('should return empty when total = 0', async () => {
      mockQueryBuilder({ getCount: 0, getMany: [] });
      const result = await service.getDeviceFromUserId(undefined, mockJwtPayload, 1, 10);
      expect(result.data).toEqual([]);
      expect(result.pagination.totalItem).toBe(0);
      expect(result.pagination.totalPage).toBe(0);
    });

    it('should return empty when page > totalPage', async () => {
      mockQueryBuilder({ getCount: 5, getMany: [] });
      const result = await service.getDeviceFromUserId(undefined, mockJwtPayload, 3, 10);
      expect(result.data).toEqual([]);
      expect(result.pagination.totalPage).toBe(0);
    });

    it('should validate manager when userId differs', async () => {
      mockQueryBuilder({ getCount: 0, getMany: [] });
      userService.validateManagerAndGet.mockResolvedValue({ ...mockSafeUser, role: UserRoleEnum.USER });
      await service.getDeviceFromUserId('3', mockJwtPayload, 1, 10);
      expect(userService.validateManagerAndGet).toHaveBeenCalledWith(mockJwtPayload, '3');
    });

    it('should return devices with status mapping', async () => {
      deviceRepository.count = jest.fn().mockResolvedValue(1);
      const devices = [{ ...mockDevice }];
      mockQueryBuilder({ getCount: 1, getMany: devices });
      jest.spyOn(service, 'getStatusMultiDevices').mockResolvedValue({ 'token-1': true });

      const result = await service.getDeviceFromUserId(undefined, mockJwtPayload, 1, 10);
      expect(result.data[0].status).toBe(DeviceStatusEnum.ONLINE);
      expect(result.pagination.totalItem).toBe(1);
    });
  });

  describe('getDeviceById', () => {
    it('should throw NotFound when device not found', async () => {
      mockQueryBuilder({ getOne: null });
      await expect(service.getDeviceById('dev-1', mockJwtPayload)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('should throw Forbidden when user not owner', async () => {
      const userPayload: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.USER, id: '99' };
      mockQueryBuilder({ getOne: { ...mockDevice, user: mockSafeUser } });
      await expect(service.getDeviceById('dev-1', userPayload)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('should throw Forbidden for admin not managing owner', async () => {
      const adminPayload: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.ADMIN, id: '50' };
      mockQueryBuilder({ getOne: { ...mockDevice, user: mockSafeUser } });
      await expect(service.getDeviceById('dev-1', adminPayload)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('should return device with status', async () => {
      jest.spyOn(service, 'getStatusByToken').mockResolvedValue(DeviceStatusEnum.ONLINE);
      mockQueryBuilder({ getOne: { ...mockDevice, user: { ...mockSafeUser, parentId: '1' } } });
      const result = await service.getDeviceById('dev-1', mockJwtPayload);
      expect(result.status).toBe(DeviceStatusEnum.ONLINE);
    });
  });

  describe('deleteCache', () => {
    it('should call pipeline del for id and token', async () => {
      const pipeline = redisService.redisClient.pipeline();
      await service.deleteCache(mockDevice);
      expect(pipeline.del).toHaveBeenCalledWith(`dvid:${mockDevice.id}`);
      expect(pipeline.del).toHaveBeenCalledWith(`dvtk:${mockDevice.token}`);
      expect(pipeline.exec).toHaveBeenCalled();
    });
  });

  describe('updateDevice', () => {
    it('should throw when payload empty', async () => {
      await expect(service.updateDevice('dev-1', {}, mockJwtPayload)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('should update device and delete cache', async () => {
      jest.spyOn(service, 'validateDeviceOwnership').mockResolvedValue({ ...mockDevice });
      deviceRepository.update.mockResolvedValue({ affected: 1 });
      const deleteCacheSpy = jest.spyOn(service, 'deleteCache').mockResolvedValue(undefined);

      const result = await service.updateDevice('dev-1', { name: 'new' }, mockJwtPayload);
      expect(result.name).toBe('new');
      expect(deviceRepository.update).toHaveBeenCalledWith({ id: 'dev-1' }, expect.objectContaining({ name: 'new' }));
      expect(deleteCacheSpy).toHaveBeenCalled();
    });

    it('should return early when nothing changes', async () => {
      jest.spyOn(service, 'validateDeviceOwnership').mockResolvedValue({ ...mockDevice });
      const deleteCacheSpy = jest.spyOn(service, 'deleteCache').mockResolvedValue(undefined);

      const result = await service.updateDevice('dev-1', { name: mockDevice.name }, mockJwtPayload);
      expect(result).toEqual(mockDevice);
      expect(deviceRepository.update).not.toHaveBeenCalled();
      expect(deleteCacheSpy).not.toHaveBeenCalled();
    });
  });

  describe('deleteDevice', () => {
    it('should throw when softDelete affected = 0', async () => {
      jest.spyOn(service, 'validateDeviceOwnership').mockResolvedValue({ ...mockDevice });
      deviceRepository.softDelete.mockResolvedValue({ affected: 0 });
      await expect(service.deleteDevice(mockJwtPayload, 'dev-1')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('should soft delete and clear cache', async () => {
      jest.spyOn(service, 'validateDeviceOwnership').mockResolvedValue({ ...mockDevice });
      deviceRepository.softDelete.mockResolvedValue({ affected: 1 });
      const deleteCacheSpy = jest.spyOn(service, 'deleteCache').mockResolvedValue(undefined);

      await service.deleteDevice(mockJwtPayload, 'dev-1');
      expect(deviceRepository.softDelete).toHaveBeenCalledWith({ id: 'dev-1' });
      expect(deleteCacheSpy).toHaveBeenCalled();
    });
  });

  describe('validateAndGetDevice', () => {
    it('should return device data from cache', async () => {
      jest.spyOn(service, 'getDeviceCacheById').mockResolvedValue({ ...mockDevice });
      const result = await service.validateAndGetDevice('dev-1');
      expect(result).toEqual({
        id: mockDevice.id,
        name: mockDevice.name,
        status: mockDevice.status,
        token: mockDevice.token,
        userId: mockDevice.userId,
      });
    });
  });

  describe('validateDeviceOwnership', () => {
    it('should allow owner', async () => {
      jest.spyOn(service, 'validateAndGetDevice').mockResolvedValue({ ...mockDevice });
      const result = await service.validateDeviceOwnership('dev-1', mockJwtPayload);
      expect(result).toBeDefined();
    });

    it('should throw Forbidden for normal user not owner', async () => {
      jest.spyOn(service, 'validateAndGetDevice').mockResolvedValue({ ...mockDevice });
      const userPayload: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.USER, id: '99' };
      await expect(service.validateDeviceOwnership('dev-1', userPayload)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('should throw Forbidden for admin not managing owner', async () => {
      jest.spyOn(service, 'validateAndGetDevice').mockResolvedValue({ ...mockDevice });
      const adminPayload: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.ADMIN, id: '50' };
      userService.validateAndGetUser.mockResolvedValue({ ...mockSafeUser, parentId: 'other' });
      await expect(service.validateDeviceOwnership('dev-1', adminPayload)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('should allow admin managing owner', async () => {
      jest.spyOn(service, 'validateAndGetDevice').mockResolvedValue({ ...mockDevice });
      const adminPayload: JwtPayload = { ...mockJwtPayload, role: UserRoleEnum.ADMIN, id: '1' };
      userService.validateAndGetUser.mockResolvedValue({ ...mockSafeUser, parentId: '1' });
      const result = await service.validateDeviceOwnership('dev-1', adminPayload);
      expect(result).toBeDefined();
    });
  });

  describe('isDeviceOwner', () => {
    it('should return true when cached', async () => {
      redisService.redisClient.getex.mockResolvedValue(JSON.stringify(['dev-1']));
      const result = await service.isDeviceOwner('dev-1', mockJwtPayload);
      expect(result).toBe(true);
      expect(redisService.redisClient.getex).toHaveBeenCalledWith(expect.any(String), 'EX', 3600);
    });

    it('should fetch from db and cache when not cached', async () => {
      redisService.redisClient.getex.mockResolvedValue(null);
      const chain = mockQueryBuilder({ getMany: [{ id: 'dev-1' }] });
      redisService.set.mockResolvedValue('OK');

      const result = await service.isDeviceOwner('dev-1', mockJwtPayload);

      expect(result).toBe(true);
      expect(chain.select).toHaveBeenCalledWith('d.id');
      expect(chain.where).toHaveBeenCalledWith('d.userId = :userId', {
        userId: mockJwtPayload.id,
      });
      expect(redisService.set).toHaveBeenCalledWith(expect.any(String), ['dev-1'], 3600);
    });

    it('should return false when device not owned', async () => {
      redisService.redisClient.getex.mockResolvedValue(null);
      mockQueryBuilder({ getMany: [{ id: 'dev-2' }] });
      redisService.set.mockResolvedValue('OK');

      const result = await service.isDeviceOwner('dev-1', mockJwtPayload);
      expect(result).toBe(false);
    });

    it('should return false when cached JSON is invalid', async () => {
      redisService.redisClient.getex.mockResolvedValue('not-json');
      const result = await service.isDeviceOwner('dev-1', mockJwtPayload);
      expect(result).toBe(false);
    });
  });

  describe('cacheDeviceById', () => {
    it('should throw when not found', async () => {
      deviceRepository.findOne.mockResolvedValue(null);
      await expect(service.cacheDeviceById('dev-1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('should cache and return device', async () => {
      deviceRepository.findOne.mockResolvedValue(mockDevice);
      const pipeline = redisService.redisClient.pipeline();
      const result = await service.cacheDeviceById('dev-1');
      expect(result.id).toBe(mockDevice.id);
      expect(pipeline.hset).toHaveBeenCalled();
      expect(pipeline.expire).toHaveBeenCalled();
      expect(pipeline.setex).toHaveBeenCalled();
      expect(pipeline.exec).toHaveBeenCalled();
    });
  });

  describe('cacheDeviceByToken', () => {
    it('should throw when token not found', async () => {
      deviceRepository.findOne.mockResolvedValue(null);
      await expect(service.cacheDeviceByToken('token-x')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('should cache and return device', async () => {
      deviceRepository.findOne.mockResolvedValue(mockDevice);
      const pipeline = redisService.redisClient.pipeline();
      const result = await service.cacheDeviceByToken('token-1');
      expect(result.token).toBe('token-1');
      expect(pipeline.hset).toHaveBeenCalled();
      expect(pipeline.setex).toHaveBeenCalled();
    });
  });

  describe('getDeviceCacheByToken', () => {
    it('should return data from redis when array result', async () => {
      const arr = ['id', 'dev-1', 'userId', '2', 'token', 't', 'name', 'n', 'status', 'OFFLINE'];
      redisService.redisClient.getDeviceByToken.mockResolvedValue(arr);
      const result = await service.getDeviceCacheByToken('token-1');
      expect(result).toEqual(
        expect.objectContaining({
          id: 'dev-1',
          userId: '2',
          token: 't',
          name: 'n',
          status: 'OFFLINE',
        }),
      );
    });

    it('should fallback to cacheDeviceByToken when no result', async () => {
      redisService.redisClient.getDeviceByToken.mockResolvedValue(null);
      const spy = jest.spyOn(service, 'cacheDeviceByToken').mockResolvedValue({ ...mockDevice });
      await service.getDeviceCacheByToken('token-1');
      expect(spy).toHaveBeenCalledWith('token-1');
    });
  });

  describe('getDeviceCacheById', () => {
    it('should return data from redis when present', async () => {
      redisService.hgetallEx.mockResolvedValue({ ...mockDevice });
      const result = await service.getDeviceCacheById('dev-1');
      expect(result).toEqual(expect.objectContaining({ id: 'dev-1', token: 'token-1' }));
    });

    it('should fallback to cacheDeviceById when empty', async () => {
      redisService.hgetallEx.mockResolvedValue({});
      const spy = jest.spyOn(service, 'cacheDeviceById').mockResolvedValue({ ...mockDevice });
      await service.getDeviceCacheById('dev-1');
      expect(spy).toHaveBeenCalledWith('dev-1');
    });
  });

  describe('getStatusMultiDevices', () => {
    it('should resolve when handleStatusResponse called', async () => {
      (MqttPublish.deviceStatus as jest.Mock).mockImplementation((_e, reqId: string) => {
        setTimeout(() => {
          service.handleStatusResponse(reqId, JSON.stringify({ 'token-1': true }));
        }, 0);
      });

      const result = await service.getStatusMultiDevices(['token-1']);
      expect(result).toEqual({ 'token-1': true });
    });

    it('should reject on timeout', async () => {
      jest.useFakeTimers();
      (MqttPublish.deviceStatus as jest.Mock).mockImplementation(() => {});
      const promise = service.getStatusMultiDevices(['token-1']);
      jest.advanceTimersByTime(3100);
      await expect(promise).rejects.toBeInstanceOf(RequestTimeoutException);
      jest.useRealTimers();
    }, 10000);
  });

  describe('getStatusByToken', () => {
    it('should return ONLINE when result truthy', async () => {
      (MqttPublish.deviceStatus as jest.Mock).mockImplementation((_e, reqId: string) => {
        setTimeout(() => service.handleStatusResponse(reqId, JSON.stringify({ 'token-1': true })), 0);
      });
      const result = await service.getStatusByToken('token-1');
      expect(result).toBe(DeviceStatusEnum.ONLINE);
    });

    it('should return OFFLINE when result falsy', async () => {
      (MqttPublish.deviceStatus as jest.Mock).mockImplementation((_e, reqId: string) => {
        setTimeout(() => service.handleStatusResponse(reqId, JSON.stringify({})), 0);
      });
      const result = await service.getStatusByToken('token-1');
      expect(result).toBe(DeviceStatusEnum.OFFLINE);
    });
  });

  describe('getStatusById', () => {
    it('should get token then status', async () => {
      jest.spyOn(service, 'getDeviceCacheById').mockResolvedValue({ ...mockDevice });
      const spy = jest.spyOn(service, 'getStatusByToken').mockResolvedValue(DeviceStatusEnum.ONLINE);
      const result = await service.getStatusById('dev-1');
      expect(spy).toHaveBeenCalledWith('token-1');
      expect(result).toBe(DeviceStatusEnum.ONLINE);
    });
  });

  describe('handleStatusResponse', () => {
    it('should ignore unknown request id', () => {
      expect(() => service.handleStatusResponse('999', '{}')).not.toThrow();
    });
  });

  describe('getDeviceOwners', () => {
    it('should return [superAdminId] when device owner is super admin', async () => {
      jest.spyOn(service, 'getDeviceCacheById').mockResolvedValue({
        ...mockDevice,
        userId: '1',
        userRole: UserRoleEnum.SUPER_ADMIN,
        userParentId: null,
      });
      const result = await service.getDeviceOwners('dev-1');
      expect(result).toEqual(['1']);
    });

    it('should return [userId, superAdminId] when no parent', async () => {
      jest.spyOn(service, 'getDeviceCacheById').mockResolvedValue({
        ...mockDevice,
        userId: '2',
        userRole: UserRoleEnum.USER,
        userParentId: null,
      });
      const result = await service.getDeviceOwners('dev-1');
      expect(result).toEqual(['2', '1']);
    });

    it('should return 3 ids for user role with parent', async () => {
      jest.spyOn(service, 'getDeviceCacheById').mockResolvedValue({
        ...mockDevice,
        userId: '2',
        userRole: UserRoleEnum.USER,
        userParentId: '1',
      });
      const result = await service.getDeviceOwners('dev-1');
      expect(result).toEqual(['2', '1', '1']);
    });

    it('should return 2 ids for admin role', async () => {
      jest.spyOn(service, 'getDeviceCacheById').mockResolvedValue({
        ...mockDevice,
        userId: '3',
        userRole: UserRoleEnum.ADMIN,
        userParentId: '1',
      });
      const result = await service.getDeviceOwners('dev-1');
      expect(result).toEqual(['3', '1']);
    });

    it('should fetch user and cache role/parent when missing', async () => {
      jest.spyOn(service, 'getDeviceCacheById').mockResolvedValue({ ...mockDevice, userId: '2' });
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
