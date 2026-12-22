import { JwtPayload } from '@/auth/constants/auth.data';
import { CacheService } from '@/local-cache/local-cache.service';
import { RedisService } from '@/redis/redis.service';
import { singleFlightLock, SingleFliKeys } from '@/shared/utils/distributed-lock.util';
import { LocalCacheKey } from '@/shared/utils/local-cache-key.util';
import { RedisChannel, RedisKey } from '@/shared/utils/redis-key.util';
import { deleteWeboskcetTopic } from '@/shared/utils/websocket.ultil';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { CreateUserData, UserRoleEnum, UserStatusEnum } from './constants/user.data';
import { User } from './entities/user.entity';
import { UserService } from './user.service';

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

jest.mock('@/shared/utils/websocket.ultil', () => ({
  deleteWeboskcetTopic: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/shared/utils/distributed-lock.util', () => ({
  singleFlightLock: jest.fn(),
  SingleFliKeys: {
    validateAndGetUser: jest.fn((id: string) => `sf:user:validate:${id}`),
    isUserDeleted: jest.fn((id: string) => `sf:user:deleted:${id}`),
    cacheDevcieById: jest.fn((id: string) => `sf:device:id:${id}`),
    cacheDevcieByToken: jest.fn((token: string) => `sf:device:token:${token}`),
  },
}));

describe('UserService', () => {
  let service: UserService;
  let userRepository: {
    findOne: jest.Mock;
    createQueryBuilder: jest.Mock;
    exists: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    softDelete: jest.Mock;
  };
  let cacheService: { get: jest.Mock; set: jest.Mock; del: jest.Mock };
  let redisService: {
    set: jest.Mock;
    del: jest.Mock;
    publish: jest.Mock;
    subscribe: jest.Mock<
      Promise<{ unsubscribe: () => Promise<void> }>,
      [string, (channel: string, message: string) => Promise<void> | void]
    >;
    redisClient: { getex: jest.Mock; setNewerDatetime: jest.Mock };
  };
  let configService: { get: jest.Mock; getOrThrow: jest.Mock };
  let eventEmitter: { emit: jest.Mock };
  let module: TestingModule;

  const MOCK_FRONTEND_URL = 'http://localhost:3000';
  const MOCK_RESET_PASSWORD_TTL = 900;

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

  beforeEach(async () => {
    userRepository = {
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(),
      exists: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      update: jest.fn(),
      softDelete: jest.fn(),
    };

    cacheService = {
      get: jest.fn(),
      set: jest.fn(),
      del: jest.fn(),
    };

    redisService = {
      set: jest.fn(),
      del: jest.fn(),
      publish: jest.fn().mockResolvedValue(undefined),
      subscribe: jest
        .fn<
          Promise<{ unsubscribe: () => Promise<void> }>,
          [string, (channel: string, message: string) => Promise<void> | void]
        >()
        .mockResolvedValue({ unsubscribe: jest.fn().mockResolvedValue(undefined) }),
      redisClient: {
        getex: jest.fn(),
        setNewerDatetime: jest.fn().mockResolvedValue(1),
      },
    };

    configService = {
      get: jest.fn((key: string, defaultValue?: unknown) => {
        if (key === 'SADMIN_TOKEN_RESET_PASSWORD_TTL') return MOCK_RESET_PASSWORD_TTL;
        return defaultValue;
      }),
      getOrThrow: jest.fn((key: string) => {
        if (key === 'FRONTEND_URL') return MOCK_FRONTEND_URL;
        throw new Error(`Missing config: ${key}`);
      }),
    };

    eventEmitter = { emit: jest.fn() };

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
        UserService,
        { provide: getRepositoryToken(User), useValue: userRepository },
        { provide: CacheService, useValue: cacheService },
        { provide: RedisService, useValue: redisService },
        { provide: ConfigService, useValue: configService },
        { provide: EventEmitter2, useValue: eventEmitter },
      ],
    }).compile();

    service = module.get<UserService>(UserService);

    await service.onApplicationBootstrap();
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
  });

  /** Builds a chainable query-builder stub and wires it to userRepository.createQueryBuilder */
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
      take: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      withDeleted: jest.fn().mockReturnThis(),
      getRawOne: jest.fn().mockResolvedValue(overrides.getRawOne),
      getOne: jest.fn().mockResolvedValue(overrides.getOne),
      getMany: jest.fn().mockResolvedValue(overrides.getMany ?? []),
      getCount: jest.fn().mockResolvedValue(overrides.getCount ?? 0),
    };
    userRepository.createQueryBuilder.mockReturnValue(chain);
    return chain;
  }

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('lifecycle', () => {
    it('registers a redis subscription for user-delete broadcasts', () => {
      expect(redisService.subscribe).toHaveBeenCalledWith(RedisChannel.USER_UPDATE_DEL, expect.any(Function));
    });

    it('clears local caches when a user-delete broadcast arrives', async () => {
      const callback = redisService.subscribe.mock.calls[0][1];
      await callback(RedisChannel.USER_UPDATE_DEL, '42');

      expect(cacheService.del).toHaveBeenCalledWith(LocalCacheKey.userDeleted('42'));
      expect(cacheService.del).toHaveBeenCalledWith(LocalCacheKey.validateAndGetUser('42', false));
      expect(cacheService.del).toHaveBeenCalledWith(LocalCacheKey.validateAndGetUser('42', true));
    });

    it('ignores empty broadcast messages', async () => {
      const callback = redisService.subscribe.mock.calls[0][1];
      await callback(RedisChannel.USER_UPDATE_DEL, '');
      expect(cacheService.del).not.toHaveBeenCalled();
    });

    it('unsubscribes on application shutdown', async () => {
      const unsubscribe = jest.fn().mockResolvedValue(undefined);
      redisService.subscribe.mockResolvedValueOnce({ unsubscribe });
      await service.onApplicationBootstrap();
      await service.onApplicationShutdown();
      expect(unsubscribe).toHaveBeenCalled();
    });
  });

  describe('findByEmail', () => {
    it('returns the user when found', async () => {
      const mockUser = { id: '1', email: 'a@b.com' } as User;
      userRepository.findOne.mockResolvedValue(mockUser);
      await expect(service.findByEmail('a@b.com')).resolves.toEqual(mockUser);
      expect(userRepository.findOne).toHaveBeenCalledWith({ where: { email: 'a@b.com' } });
    });

    it('returns null when not found', async () => {
      userRepository.findOne.mockResolvedValue(null);
      await expect(service.findByEmail('none@b.com')).resolves.toBeNull();
    });
  });

  describe('getSuperAdminId', () => {
    it('throws NotFoundException if super admin not found', async () => {
      mockQueryBuilder({ getRawOne: null });
      await expect(service.getSuperAdminId()).rejects.toThrow(NotFoundException);
    });

    it('returns id when super admin found', async () => {
      mockQueryBuilder({ getRawOne: { id: '1' } });
      await expect(service.getSuperAdminId()).resolves.toBe('1');
    });

    it('caches super admin id after first call', async () => {
      const chain = mockQueryBuilder({ getRawOne: { id: '1' } });
      await service.getSuperAdminId();
      await expect(service.getSuperAdminId()).resolves.toBe('1');
      expect(userRepository.createQueryBuilder).toHaveBeenCalledTimes(1);
      expect(chain.getRawOne).toHaveBeenCalledTimes(1);
    });
  });

  describe('createUser', () => {
    const userData: CreateUserData = {
      email: 'user@example.com',
      name: 'user name',
      password: '12121314',
      role: UserRoleEnum.USER,
    };

    it('throws ForbiddenException when current user role is not higher', async () => {
      const payload = { ...mockJwtPayload, role: UserRoleEnum.USER };
      await expect(service.createUser(userData, payload)).rejects.toThrow(ForbiddenException);
    });

    it('throws ForbiddenException when email already used', async () => {
      userRepository.exists.mockResolvedValue(true);
      await expect(service.createUser(userData, mockJwtPayload)).rejects.toThrow(ForbiddenException);
    });

    it('creates user, returns safe representation, and emits event', async () => {
      const createdUser = {
        id: '2',
        parentId: '1',
        email: userData.email,
        name: userData.name,
        passwordHash: 'abc',
        role: userData.role,
        status: UserStatusEnum.ACTIVE,
        createdAt: new Date(),
      };
      userRepository.exists.mockResolvedValue(false);
      userRepository.create.mockReturnValue(createdUser);
      userRepository.save.mockResolvedValue(createdUser);

      const result = await service.createUser(userData, mockJwtPayload);

      expect(userRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          parentId: '1',
          email: userData.email,
          name: userData.name,
          role: userData.role,
        }),
      );
      expect(result).toEqual({
        id: createdUser.id,
        email: createdUser.email,
        name: createdUser.name,
        parentId: createdUser.parentId,
        role: createdUser.role,
        status: createdUser.status,
        createdAt: createdUser.createdAt,
      });
      expect(eventEmitter.emit).toHaveBeenCalled();
    });

    it('creates user without current user and emits no event', async () => {
      const createdUser = {
        id: '2',
        parentId: null,
        email: userData.email,
        name: userData.name,
        passwordHash: 'abc',
        role: userData.role,
        status: UserStatusEnum.ACTIVE,
        createdAt: new Date(),
      };
      userRepository.exists.mockResolvedValue(false);
      userRepository.create.mockReturnValue(createdUser);
      userRepository.save.mockResolvedValue(createdUser);

      const result = await service.createUser(userData, null);

      expect(userRepository.create).toHaveBeenCalledWith(expect.objectContaining({ parentId: null }));
      expect(eventEmitter.emit).not.toHaveBeenCalled();
      expect(result).toEqual({
        id: createdUser.id,
        email: createdUser.email,
        name: createdUser.name,
        parentId: createdUser.parentId,
        role: createdUser.role,
        status: createdUser.status,
        createdAt: createdUser.createdAt,
      });
    });
  });

  describe('findById', () => {
    it('returns user when found', async () => {
      mockQueryBuilder({ getOne: mockSafeUser });
      await expect(service.findById('2')).resolves.toEqual(mockSafeUser);
    });

    it('returns null when not found', async () => {
      mockQueryBuilder({ getOne: null });
      await expect(service.findById('999')).resolves.toBeNull();
    });
  });

  describe('rename', () => {
    it('throws NotFoundException when target user does not exist', async () => {
      cacheService.get.mockResolvedValue(null);
      mockQueryBuilder({ getOne: null });
      await expect(service.rename('999', 'new', mockJwtPayload)).rejects.toThrow(NotFoundException);
    });

    it('throws BadRequestException when update affects 0 rows', async () => {
      cacheService.get.mockResolvedValue(mockSafeUser);
      userRepository.update.mockResolvedValue({ affected: 0 });
      await expect(service.rename('2', 'new', mockJwtPayload)).rejects.toThrow(BadRequestException);
    });

    it('renames successfully for SUPER_ADMIN and publishes update', async () => {
      cacheService.get.mockResolvedValue(mockSafeUser);
      userRepository.update.mockResolvedValue({ affected: 1 });

      const result = await service.rename('2', 'new name', mockJwtPayload);

      expect(userRepository.update).toHaveBeenCalledWith('2', { name: 'new name' });
      expect(redisService.publish).toHaveBeenCalledWith(RedisChannel.USER_UPDATE_DEL, '2');
      expect(result.name).toBe('new name');
    });

    it('renames successfully when current user is the parent (ADMIN)', async () => {
      cacheService.get.mockResolvedValue({ ...mockSafeUser, parentId: '3' });
      userRepository.update.mockResolvedValue({ affected: 1 });

      const result = await service.rename('2', 'new name', {
        ...mockJwtPayload,
        id: '3',
        role: UserRoleEnum.ADMIN,
      });

      expect(result.name).toBe('new name');
    });

    it('throws NotFoundException when ADMIN is not the parent', async () => {
      cacheService.get.mockResolvedValue({ ...mockSafeUser, parentId: '999' });
      await expect(
        service.rename('2', 'new name', {
          ...mockJwtPayload,
          id: '3',
          role: UserRoleEnum.ADMIN,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('still returns the updated user when publish throws', async () => {
      cacheService.get.mockResolvedValue(mockSafeUser);
      userRepository.update.mockResolvedValue({ affected: 1 });
      redisService.publish.mockRejectedValueOnce(new Error('redis down'));

      const result = await service.rename('2', 'new name', mockJwtPayload);
      expect(result.name).toBe('new name');
    });
  });

  describe('getUserInfo', () => {
    it('returns user when current user is the same user', async () => {
      cacheService.get.mockResolvedValue(mockSafeUser);
      await expect(service.getUserInfo('2', { ...mockJwtPayload, id: '2', role: UserRoleEnum.USER })).resolves.toEqual(
        mockSafeUser,
      );
    });

    it('returns user when current user is SUPER_ADMIN', async () => {
      cacheService.get.mockResolvedValue(mockSafeUser);
      await expect(service.getUserInfo('2', mockJwtPayload)).resolves.toEqual(mockSafeUser);
    });

    it('throws NotFoundException when USER requests another user', async () => {
      cacheService.get.mockResolvedValue({ ...mockSafeUser, parentId: '999' });
      await expect(service.getUserInfo('2', { ...mockJwtPayload, id: '3', role: UserRoleEnum.USER })).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws NotFoundException when ADMIN is not the parent', async () => {
      cacheService.get.mockResolvedValue({ ...mockSafeUser, parentId: '999' });
      await expect(service.getUserInfo('2', { ...mockJwtPayload, id: '3', role: UserRoleEnum.ADMIN })).rejects.toThrow(
        NotFoundException,
      );
    });

    it('returns user when ADMIN is the parent', async () => {
      cacheService.get.mockResolvedValue({ ...mockSafeUser, parentId: '3' });
      await expect(service.getUserInfo('2', { ...mockJwtPayload, id: '3', role: UserRoleEnum.ADMIN })).resolves.toEqual(
        { ...mockSafeUser, parentId: '3' },
      );
    });
  });

  describe('getUsers', () => {
    it('uses offset-based pagination when page is provided', async () => {
      const chain = mockQueryBuilder({ getCount: 1, getMany: [mockSafeUser] });

      const result = await service.getUsers(mockJwtPayload, 1, undefined, 10);

      expect(result.pagination).toEqual(expect.objectContaining({ page: 1, limit: 10, totalItem: 1 }));
      expect(chain.getCount).toHaveBeenCalled();
      expect(chain.skip).toHaveBeenCalledWith(0);
      expect(chain.take).toHaveBeenCalledWith(10);
    });

    it('uses offset-based pagination when both page and lastId are undefined', async () => {
      const chain = mockQueryBuilder({ getCount: 1, getMany: [mockSafeUser] });

      const result = await service.getUsers(mockJwtPayload, undefined, undefined, 10);

      expect(result.pagination).toEqual(expect.objectContaining({ page: 1, limit: 10, totalItem: 1 }));
      expect(chain.getCount).toHaveBeenCalled();
    });

    it('uses cursor-based pagination when page is undefined and lastId provided', async () => {
      const chain = mockQueryBuilder({ getMany: [mockSafeUser] });

      const result = await service.getUsers(mockJwtPayload, undefined, '5', 10);

      expect(result.pagination).toEqual(expect.objectContaining({ limit: 10, lastId: '5', hasNextPage: false }));
      expect(chain.getCount).not.toHaveBeenCalled();
      expect(chain.take).toHaveBeenCalledWith(11); // limit + 1 probe
      expect(chain.where).toHaveBeenCalledWith('u.id > :lastId', { lastId: '5' });
    });

    it('reports hasNextPage=true when an extra row is returned', async () => {
      const rows = Array.from({ length: 11 }, (_, i) => ({ ...mockSafeUser, id: String(i + 1) }));
      mockQueryBuilder({ getMany: rows });

      const result = await service.getUsers(mockJwtPayload, undefined, '0', 10);

      expect(result.data).toHaveLength(10);
      expect(result.pagination).toEqual(expect.objectContaining({ limit: 10, hasNextPage: true }));
    });

    it('throws BadRequestException when requested page is out of range', async () => {
      mockQueryBuilder({ getCount: 5 });
      await expect(service.getUsers(mockJwtPayload, 5, undefined, 10)).rejects.toThrow(BadRequestException);
    });

    it('returns empty page when there are no users', async () => {
      mockQueryBuilder({ getCount: 0 });
      const result = await service.getUsers(mockJwtPayload, 1, undefined, 10);
      expect(result).toEqual({
        data: [],
        pagination: {
          page: 1,
          limit: 10,
          totalPage: 0,
          totalItem: 0,
          canNext: false,
          canPrev: false,
        },
      });
    });

    it('filters by keyword and role', async () => {
      const chain = mockQueryBuilder({ getCount: 1, getMany: [mockSafeUser] });

      await service.getUsers(mockJwtPayload, 1, undefined, 10, 'foo', UserRoleEnum.ADMIN);

      expect(chain.andWhere).toHaveBeenCalledWith('u.role = :role', {
        role: UserRoleEnum.ADMIN,
      });
      expect(chain.andWhere).toHaveBeenCalledWith('(u.email ILIKE :keyword OR u.name ILIKE :keyword)', {
        keyword: '%foo%',
      });
    });

    it('scopes non-super-admins to themselves and their children (offset path)', async () => {
      const chain = mockQueryBuilder({ getCount: 1, getMany: [mockSafeUser] });
      const admin = { ...mockJwtPayload, id: '9', role: UserRoleEnum.ADMIN };

      await service.getUsers(admin, 1, undefined, 10);

      expect(chain.where).toHaveBeenCalledWith('u.id = :currentUserId', { currentUserId: '9' });
      expect(chain.orWhere).toHaveBeenCalledWith('u.parent_id = :currentUserId', {
        currentUserId: '9',
      });
    });

    it('scopes non-super-admins in cursor path', async () => {
      const chain = mockQueryBuilder({ getMany: [mockSafeUser] });
      const admin = { ...mockJwtPayload, id: '9', role: UserRoleEnum.ADMIN };

      await service.getUsers(admin, undefined, '0', 10);

      expect(chain.andWhere).toHaveBeenCalledWith('u.parent_id = :currentUserId OR u.id = :currentUserId', {
        currentUserId: '9',
      });
    });
  });

  describe('deleteUser', () => {
    it('throws NotFoundException when target user does not exist', async () => {
      cacheService.get.mockResolvedValue(null);
      mockQueryBuilder({ getOne: null });
      await expect(service.deleteUser('999', mockJwtPayload)).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when ADMIN is not the parent', async () => {
      cacheService.get.mockResolvedValue({ ...mockSafeUser, parentId: '999' });
      await expect(service.deleteUser('2', { ...mockJwtPayload, id: '3', role: UserRoleEnum.ADMIN })).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws BadRequestException when softDelete affects 0 rows', async () => {
      cacheService.get.mockResolvedValue({ ...mockSafeUser });
      userRepository.softDelete.mockResolvedValue({ affected: 0 });
      await expect(service.deleteUser('2', mockJwtPayload)).rejects.toThrow(BadRequestException);
    });

    it('deletes user, cleans redis/websocket topics, and emits event', async () => {
      cacheService.get.mockResolvedValue({ ...mockSafeUser });
      userRepository.softDelete.mockResolvedValue({ affected: 1 });
      redisService.del.mockResolvedValue(1);

      await expect(service.deleteUser('2', mockJwtPayload)).resolves.toBe(true);

      expect(redisService.del).toHaveBeenCalledWith(RedisKey.userDeleted('2'));
      expect(redisService.publish).toHaveBeenCalledWith(RedisChannel.USER_UPDATE_DEL, '2');
      expect(deleteWeboskcetTopic).toHaveBeenCalledWith(redisService, '2');
      expect(eventEmitter.emit).toHaveBeenCalled();
    });

    it('still succeeds when redis cleanup throws', async () => {
      cacheService.get.mockResolvedValue({ ...mockSafeUser });
      userRepository.softDelete.mockResolvedValue({ affected: 1 });
      redisService.del.mockRejectedValue(new Error('redis down'));

      await expect(service.deleteUser('2', mockJwtPayload)).resolves.toBe(true);
      expect(deleteWeboskcetTopic).toHaveBeenCalledWith(redisService, '2');
    });
  });

  describe('changePassword', () => {
    it('throws NotFoundException when user not found', async () => {
      mockQueryBuilder({ getOne: null });
      await expect(service.changePassword('1', 'old', 'new')).rejects.toThrow(NotFoundException);
    });

    it('throws ForbiddenException when old password equals new password', async () => {
      mockQueryBuilder({ getOne: { id: '1', passwordHash: 'hash' } });
      await expect(service.changePassword('1', 'same', 'same')).rejects.toThrow(ForbiddenException);
    });

    it('throws ForbiddenException when old password is wrong', async () => {
      mockQueryBuilder({ getOne: { id: '1', passwordHash: bcrypt.hashSync('correct', 10) } });
      await expect(service.changePassword('1', 'wrong', 'new')).rejects.toThrow(ForbiddenException);
    });

    it('changes password successfully', async () => {
      const user = { id: '1', passwordHash: bcrypt.hashSync('old', 10) };
      mockQueryBuilder({ getOne: user });
      userRepository.save.mockResolvedValue(user);

      await expect(service.changePassword('1', 'old', 'new')).resolves.toBe(true);

      expect(userRepository.save).toHaveBeenCalled();
      expect(bcrypt.compareSync('new', user.passwordHash)).toBe(true);
    });
  });

  describe('saveUpdatedUser', () => {
    it('publishes update and saves user', async () => {
      const user = { ...mockSafeUser } as User;
      userRepository.save.mockResolvedValue(user);

      const result = await service.saveUpdatedUser(user);

      expect(redisService.publish).toHaveBeenCalledWith(RedisChannel.USER_UPDATE_DEL, user.id);
      expect(userRepository.save).toHaveBeenCalledWith(user);
      expect(result).toEqual(user);
    });
  });

  describe('generateResetPasswordUrl', () => {
    it('generates url with normalized frontend base and stores token', async () => {
      cacheService.get.mockResolvedValue(mockSafeUser);
      redisService.set.mockResolvedValue('OK');

      const result = await service.generateResetPasswordUrl('2');

      expect(redisService.set).toHaveBeenCalledWith(
        RedisKey.forgotPasswordToken(mockSafeUser.email),
        expect.any(String),
        MOCK_RESET_PASSWORD_TTL,
      );
      expect(result).toContain(`${MOCK_FRONTEND_URL}/reset-password?token=`);
      expect(result).toContain(`email=${mockSafeUser.email}`);
    });

    it('throws NotFoundException when user not found', async () => {
      cacheService.get.mockResolvedValue(null);
      mockQueryBuilder({ getOne: null });
      await expect(service.generateResetPasswordUrl('999')).rejects.toThrow(NotFoundException);
    });
  });

  describe('validateAndGetUser', () => {
    it('returns cached user without hitting the db', async () => {
      cacheService.get.mockResolvedValue(mockSafeUser);
      await expect(service.validateAndGetUser('2')).resolves.toEqual(mockSafeUser);
      expect(userRepository.createQueryBuilder).not.toHaveBeenCalled();
      expect(singleFlightLock).not.toHaveBeenCalled();
    });

    it('queries db on cache miss and populates local cache with 30_000 TTL', async () => {
      cacheService.get.mockResolvedValue(null);
      mockQueryBuilder({ getOne: mockSafeUser });

      await expect(service.validateAndGetUser('2')).resolves.toEqual(mockSafeUser);
      expect(cacheService.set).toHaveBeenCalledWith(LocalCacheKey.validateAndGetUser('2', false), mockSafeUser, 30_000);
    });

    it('uses single-flight lock keyed by user id on cache miss', async () => {
      cacheService.get.mockResolvedValue(null);
      mockQueryBuilder({ getOne: mockSafeUser });

      await service.validateAndGetUser('2');

      expect(singleFlightLock).toHaveBeenCalledWith(
        redisService,
        SingleFliKeys.validateAndGetUser('2'),
        expect.any(Function),
      );
    });

    it('throws NotFoundException when not found and does not cache', async () => {
      cacheService.get.mockResolvedValue(null);
      mockQueryBuilder({ getOne: null });

      await expect(service.validateAndGetUser('999')).rejects.toThrow(NotFoundException);
      expect(cacheService.set).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when single-flight lock fails', async () => {
      cacheService.get.mockResolvedValue(null);
      (singleFlightLock as jest.Mock).mockResolvedValueOnce({
        status: 'err',
        error: 'lock timeout',
      });

      await expect(service.validateAndGetUser('999')).rejects.toThrow(NotFoundException);
    });

    it('includes soft-deleted rows when includeDeleted is true', async () => {
      cacheService.get.mockResolvedValue(null);
      const chain = mockQueryBuilder({ getOne: mockSafeUser });

      await service.validateAndGetUser('2', true);

      expect(chain.withDeleted).toHaveBeenCalled();
      expect(cacheService.get).toHaveBeenCalledWith(LocalCacheKey.validateAndGetUser('2', true));
    });
  });

  describe('validateUserManager', () => {
    it('resolves when current user is the target user', async () => {
      await expect(service.validateUserManager(mockJwtPayload, mockJwtPayload.id)).resolves.toBeUndefined();
    });

    it('resolves when current user is SUPER_ADMIN', async () => {
      await expect(service.validateUserManager(mockJwtPayload, '999')).resolves.toBeUndefined();
    });

    it('throws NotFoundException when current user is USER and not the owner', async () => {
      await expect(
        service.validateUserManager({ ...mockJwtPayload, id: '3', role: UserRoleEnum.USER }, '2'),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when ADMIN is not the parent', async () => {
      cacheService.get.mockResolvedValue({ ...mockSafeUser, parentId: '999' });
      await expect(
        service.validateUserManager({ ...mockJwtPayload, id: '3', role: UserRoleEnum.ADMIN }, '2'),
      ).rejects.toThrow(NotFoundException);
    });

    it('resolves when ADMIN is the parent', async () => {
      cacheService.get.mockResolvedValue({ ...mockSafeUser, parentId: '3' });
      await expect(
        service.validateUserManager({ ...mockJwtPayload, id: '3', role: UserRoleEnum.ADMIN }, '2'),
      ).resolves.toBeUndefined();
    });
  });

  describe('validateManagerAndGet', () => {
    it('returns user when current user is the target user', async () => {
      cacheService.get.mockResolvedValue(mockSafeUser);
      await expect(service.validateManagerAndGet({ ...mockJwtPayload, id: '2' }, '2')).resolves.toEqual(mockSafeUser);
    });

    it('returns user when current user is SUPER_ADMIN', async () => {
      cacheService.get.mockResolvedValue(mockSafeUser);
      await expect(service.validateManagerAndGet(mockJwtPayload, '2')).resolves.toEqual(mockSafeUser);
    });

    it('throws NotFoundException when current user is USER and not the owner', async () => {
      cacheService.get.mockResolvedValue({ ...mockSafeUser, parentId: '999' });
      await expect(
        service.validateManagerAndGet({ ...mockJwtPayload, id: '3', role: UserRoleEnum.USER }, '2'),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when ADMIN is not the parent', async () => {
      cacheService.get.mockResolvedValue({ ...mockSafeUser, parentId: '999' });
      await expect(
        service.validateManagerAndGet({ ...mockJwtPayload, id: '3', role: UserRoleEnum.ADMIN }, '2'),
      ).rejects.toThrow(NotFoundException);
    });

    it('returns user when ADMIN is the parent', async () => {
      const parentUser = { ...mockSafeUser, parentId: '3' };
      cacheService.get.mockResolvedValue(parentUser);
      await expect(
        service.validateManagerAndGet({ ...mockJwtPayload, id: '3', role: UserRoleEnum.ADMIN }, '2'),
      ).resolves.toEqual(parentUser);
    });
  });

  describe('getIdAndManagerIds', () => {
    it('returns only the super admin id for a SUPER_ADMIN target', async () => {
      cacheService.get.mockResolvedValue({ ...mockSafeUser, role: UserRoleEnum.SUPER_ADMIN });
      mockQueryBuilder({ getRawOne: { id: '1' } });
      await expect(service.getIdAndManagerIds('2')).resolves.toEqual(['1']);
    });

    it('returns [superAdmin, self] when target has no parent', async () => {
      cacheService.get.mockResolvedValue({ ...mockSafeUser, parentId: null });
      mockQueryBuilder({ getRawOne: { id: '1' } });
      await expect(service.getIdAndManagerIds('2')).resolves.toEqual(['1', '2']);
    });

    it('returns [superAdmin, self] when parent is the super admin', async () => {
      cacheService.get.mockResolvedValue({ ...mockSafeUser, parentId: '1' });
      mockQueryBuilder({ getRawOne: { id: '1' } });
      await expect(service.getIdAndManagerIds('2')).resolves.toEqual(['1', '2']);
    });

    it('returns [superAdmin, parent, self] for a regular child', async () => {
      cacheService.get.mockResolvedValue({ ...mockSafeUser, parentId: '5' });
      mockQueryBuilder({ getRawOne: { id: '1' } });
      await expect(service.getIdAndManagerIds('2')).resolves.toEqual(['1', '5', '2']);
    });
  });

  describe('getDirectChildIds', () => {
    it('returns ids of direct children', async () => {
      mockQueryBuilder({ getMany: [{ id: '3' }, { id: '4' }] });
      await expect(service.getDirectChildIds('1')).resolves.toEqual(['3', '4']);
    });
  });

  describe('isDeleted', () => {
    it('returns true when local cache says deleted (skips redis/db)', async () => {
      cacheService.get.mockResolvedValue('1');
      await expect(service.isDeleted('2')).resolves.toBe(true);
      expect(redisService.redisClient.getex).not.toHaveBeenCalled();
    });

    it('returns false when local cache says not deleted', async () => {
      cacheService.get.mockResolvedValue('0');
      await expect(service.isDeleted('2')).resolves.toBe(false);
    });

    it('returns true from redis and warms local cache', async () => {
      cacheService.get.mockResolvedValue(undefined);
      redisService.redisClient.getex.mockResolvedValue('1');
      await expect(service.isDeleted('2')).resolves.toBe(true);
      expect(cacheService.set).toHaveBeenCalledWith(LocalCacheKey.userDeleted('2'), '1', 30_000);
    });

    it('returns false from redis and warms local cache', async () => {
      cacheService.get.mockResolvedValue(undefined);
      redisService.redisClient.getex.mockResolvedValue('0');
      await expect(service.isDeleted('2')).resolves.toBe(false);
      expect(cacheService.set).toHaveBeenCalledWith(LocalCacheKey.userDeleted('2'), '0', 30_000);
    });

    it('queries db on cache+redis miss, writes through to redis and local cache (deleted)', async () => {
      const deletedAt = new Date().toISOString();
      cacheService.get.mockResolvedValue(undefined);
      redisService.redisClient.getex.mockResolvedValue(null);
      mockQueryBuilder({ getRawOne: { deletedAt } });
      redisService.redisClient.setNewerDatetime.mockResolvedValue(1);

      await expect(service.isDeleted('2')).resolves.toBe(true);
      expect(redisService.redisClient.setNewerDatetime).toHaveBeenCalledWith(
        RedisKey.userDeleted('2'),
        deletedAt,
        3 * 60 * 60,
      );
      expect(cacheService.set).toHaveBeenCalledWith(LocalCacheKey.userDeleted('2'), deletedAt, 30_000);
    });

    it('queries db on cache+redis miss, writes through to redis and local cache (not deleted)', async () => {
      cacheService.get.mockResolvedValue(undefined);
      redisService.redisClient.getex.mockResolvedValue(null);
      mockQueryBuilder({ getRawOne: { deletedAt: null } });
      redisService.set.mockResolvedValue('OK');

      await expect(service.isDeleted('2')).resolves.toBe(false);
      expect(redisService.set).toHaveBeenCalledWith(RedisKey.userDeleted('2'), '0', 3 * 60 * 60);
      expect(cacheService.set).toHaveBeenCalledWith(LocalCacheKey.userDeleted('2'), '0', 30_000);
    });

    it('uses single-flight lock keyed by user id on db fallback', async () => {
      cacheService.get.mockResolvedValue(undefined);
      redisService.redisClient.getex.mockResolvedValue(null);
      mockQueryBuilder({ getRawOne: { deletedAt: null } });
      redisService.set.mockResolvedValue('OK');

      await service.isDeleted('2');

      expect(singleFlightLock).toHaveBeenCalledWith(
        redisService,
        SingleFliKeys.isUserDeleted('2'),
        expect.any(Function),
      );
    });

    it('throws ConflictException when setNewerDatetime returns falsy (concurrent update)', async () => {
      const deletedAt = new Date().toISOString();
      cacheService.get.mockResolvedValue(undefined);
      redisService.redisClient.getex.mockResolvedValue(null);
      mockQueryBuilder({ getRawOne: { deletedAt } });
      redisService.redisClient.setNewerDatetime.mockResolvedValue(0);

      await expect(service.isDeleted('2')).rejects.toThrow(ConflictException);
    });

    it('throws NotFoundException when user not found in db', async () => {
      cacheService.get.mockResolvedValue(undefined);
      redisService.redisClient.getex.mockResolvedValue(null);
      mockQueryBuilder({ getRawOne: null });
      await expect(service.isDeleted('999')).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when single-flight lock fails in db fallback', async () => {
      cacheService.get.mockResolvedValue(undefined);
      redisService.redisClient.getex.mockResolvedValue(null);
      (singleFlightLock as jest.Mock).mockResolvedValueOnce({
        status: 'err',
        error: 'lock timeout',
      });

      await expect(service.isDeleted('999')).rejects.toThrow(NotFoundException);
    });
  });
});
