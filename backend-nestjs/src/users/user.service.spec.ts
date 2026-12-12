import { JwtPayload } from '@/auth/constants/auth.data';
import { RedisService } from '@/redis/redis.service';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { CreateUserData, UserRoleEnum, UserStatusEnum } from './constants/user.data';
import { User } from './entities/user.entity';
import { UserService } from './user.service';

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
  let redisService: {
    get: jest.Mock;
    set: jest.Mock;
    del: jest.Mock;
    hgetex: jest.Mock;
    hsetex: jest.Mock;
    redisClient: { hdel: jest.Mock };
    publish: jest.Mock;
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

    redisService = {
      get: jest.fn(),
      set: jest.fn(),
      del: jest.fn(),
      hgetex: jest.fn(),
      hsetex: jest.fn(),
      redisClient: { hdel: jest.fn() },
      publish: jest.fn(),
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

    module = await Test.createTestingModule({
      providers: [
        UserService,
        { provide: getRepositoryToken(User), useValue: userRepository },
        { provide: RedisService, useValue: redisService },
        { provide: ConfigService, useValue: configService },
        { provide: EventEmitter2, useValue: eventEmitter },
      ],
    }).compile();

    service = module.get<UserService>(UserService);

    service.onModuleInit();
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
  });

  function mockQueryBuilder(overrides: { getRawOne?: any; getOne?: any; getMany?: any; getCount?: any }) {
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

  describe('onModuleInit', () => {
    it('should load config values', () => {
      service.onModuleInit();
      expect(configService.getOrThrow).toHaveBeenCalledWith('FRONTEND_URL');
      expect(configService.get).toHaveBeenCalledWith('SADMIN_TOKEN_RESET_PASSWORD_TTL', 900);
    });
  });

  describe('findByEmail', () => {
    it('should return the user when found', async () => {
      const mockUser = { id: '1', email: 'a@b.com' } as User;
      userRepository.findOne.mockResolvedValue(mockUser);
      const result = await service.findByEmail('a@b.com');
      expect(userRepository.findOne).toHaveBeenCalledWith({ where: { email: 'a@b.com' } });
      expect(result).toEqual(mockUser);
    });

    it('should return null when not found', async () => {
      userRepository.findOne.mockResolvedValue(null);
      expect(await service.findByEmail('none@b.com')).toBeNull();
    });
  });

  describe('getSuperAdminId', () => {
    it('should throw NotFoundException if super admin not found', async () => {
      mockQueryBuilder({ getRawOne: null });
      await expect(service.getSuperAdminId()).rejects.toThrow(NotFoundException);
    });

    it('should return id when super admin found', async () => {
      mockQueryBuilder({ getRawOne: { id: '1' } });
      expect(await service.getSuperAdminId()).toBe('1');
    });

    it('should cache super admin id after first call', async () => {
      const chain = mockQueryBuilder({ getRawOne: { id: '1' } });
      await service.getSuperAdminId();
      const result = await service.getSuperAdminId();
      expect(result).toBe('1');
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

    it('should throw when current user role is not higher', async () => {
      const payload = { ...mockJwtPayload, role: UserRoleEnum.USER };
      await expect(service.createUser(userData, payload)).rejects.toThrow(ForbiddenException);
    });

    it('should throw when email already used', async () => {
      userRepository.exists.mockResolvedValue(true);
      await expect(service.createUser(userData, mockJwtPayload)).rejects.toThrow(ForbiddenException);
    });

    it('should create user successfully', async () => {
      const createdUser = {
        id: '2',
        parentId: '1',
        email: userData.email,
        name: userData.name,
        passwordHash: 'abc',
        role: userData.role,
        status: UserStatusEnum.ACTIVE,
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
      });
    });

    it('should create user without current user (no event emitted)', async () => {
      const createdUser = {
        id: '2',
        parentId: null,
        email: userData.email,
        name: userData.name,
        passwordHash: 'abc',
        role: userData.role,
        status: UserStatusEnum.ACTIVE,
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
      });
    });
  });

  describe('findById', () => {
    it('should return user when found', async () => {
      mockQueryBuilder({ getOne: mockSafeUser });
      expect(await service.findById('2')).toEqual(mockSafeUser);
    });

    it('should return null when not found', async () => {
      mockQueryBuilder({ getOne: null });
      expect(await service.findById('999')).toBeNull();
    });
  });

  describe('rename', () => {
    it('should throw NotFoundException when user not found', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockRejectedValue(new NotFoundException());
      await expect(service.rename('999', 'new', mockJwtPayload)).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException when no authority', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue({ ...mockSafeUser, parentId: '999' });
      await expect(
        service.rename('2', 'new', { ...mockJwtPayload, id: '3', role: UserRoleEnum.ADMIN }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw BadRequestException when update affects 0 rows', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue({ ...mockSafeUser });
      userRepository.update.mockResolvedValue({ affected: 0 });
      await expect(service.rename('2', 'new', mockJwtPayload)).rejects.toThrow(BadRequestException);
    });

    it('should rename successfully when current user is SUPER_ADMIN', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue({ ...mockSafeUser });
      userRepository.update.mockResolvedValue({ affected: 1 });

      const result = await service.rename('2', 'new name', mockJwtPayload);

      expect(userRepository.update).toHaveBeenCalledWith('2', { name: 'new name' });
      expect(result.name).toBe('new name');
    });

    it('should rename successfully when current user is the parent', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue({ ...mockSafeUser, parentId: '3' });
      userRepository.update.mockResolvedValue({ affected: 1 });

      const result = await service.rename('2', 'new name', {
        ...mockJwtPayload,
        id: '3',
        role: UserRoleEnum.ADMIN,
      });

      expect(result.name).toBe('new name');
    });
  });

  describe('getUserInfo', () => {
    it('should return user when currentUser is the same user', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue(mockSafeUser);
      const result = await service.getUserInfo('2', { ...mockJwtPayload, id: '2' });
      expect(result).toEqual(mockSafeUser);
    });

    it('should return user when currentUser is SUPER_ADMIN', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue(mockSafeUser);
      const result = await service.getUserInfo('2', mockJwtPayload);
      expect(result).toEqual(mockSafeUser);
    });

    it('should throw ForbiddenException when currentUser is USER and not owner', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue({ ...mockSafeUser, parentId: '999' });
      await expect(service.getUserInfo('2', { ...mockJwtPayload, id: '3', role: UserRoleEnum.USER })).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should throw ForbiddenException when admin is not the parent', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue({ ...mockSafeUser, parentId: '999' });
      await expect(service.getUserInfo('2', { ...mockJwtPayload, id: '3', role: UserRoleEnum.ADMIN })).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should return user when admin is the parent', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue({ ...mockSafeUser, parentId: '3' });
      const result = await service.getUserInfo('2', { ...mockJwtPayload, id: '3', role: UserRoleEnum.ADMIN });
      expect(result).toEqual({ ...mockSafeUser, parentId: '3' });
    });
  });

  describe('getUsers', () => {
    it('should use offset-based pagination when page is provided', async () => {
      const spy = jest.spyOn(service as any, 'getUserOffsetBased').mockResolvedValue({
        data: [],
        pagination: { page: 1, limit: 10, totalPage: 0, totalItem: 0, canNext: false, canPrev: false },
      });
      await service.getUsers(mockJwtPayload, 1, undefined, 10);
      expect(spy).toHaveBeenCalledWith(mockJwtPayload, 1, 10, undefined, undefined);
    });

    it('should use offset-based pagination when lastId is undefined', async () => {
      const spy = jest.spyOn(service as any, 'getUserOffsetBased').mockResolvedValue({
        data: [],
        pagination: { page: 1, limit: 10, totalPage: 0, totalItem: 0, canNext: false, canPrev: false },
      });
      await service.getUsers(mockJwtPayload, undefined, undefined, 10);
      expect(spy).toHaveBeenCalledWith(mockJwtPayload, 1, 10, undefined, undefined);
    });

    it('should use cursor-based pagination when page is undefined and lastId provided', async () => {
      const spy = jest.spyOn(service as any, 'getUserCursorBased').mockResolvedValue({
        data: [],
        pagination: { limit: 10, lastId: '5', hasNextPage: false },
      });
      await service.getUsers(mockJwtPayload, undefined, '5', 10);
      expect(spy).toHaveBeenCalledWith(mockJwtPayload, '5', 10, undefined, undefined);
    });
  });

  describe('deleteUser', () => {
    it('should throw NotFoundException when user not found', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockRejectedValue(new NotFoundException());
      await expect(service.deleteUser('999', mockJwtPayload)).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException when no authority', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue({ ...mockSafeUser, parentId: '999' });
      await expect(service.deleteUser('2', { ...mockJwtPayload, id: '3', role: UserRoleEnum.ADMIN })).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should throw BadRequestException when softDelete affects 0 rows', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue({ ...mockSafeUser });
      userRepository.softDelete.mockResolvedValue({ affected: 0 });
      await expect(service.deleteUser('2', mockJwtPayload)).rejects.toThrow(BadRequestException);
    });

    it('should delete user and clean up redis/emit event', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue({ ...mockSafeUser });
      userRepository.softDelete.mockResolvedValue({ affected: 1 });
      redisService.redisClient.hdel.mockResolvedValue(1);

      const result = await service.deleteUser('2', mockJwtPayload);

      expect(result).toBe(true);
      expect(redisService.redisClient.hdel).toHaveBeenCalledWith('user-deleted', '2');
      expect(eventEmitter.emit).toHaveBeenCalled();
    });
  });

  describe('changePassword', () => {
    it('should throw NotFoundException when user not found', async () => {
      mockQueryBuilder({ getOne: null });
      await expect(service.changePassword('1', 'old', 'new')).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException when old password equals new password', async () => {
      mockQueryBuilder({ getOne: { id: '1', passwordHash: 'hash' } });
      await expect(service.changePassword('1', 'same', 'same')).rejects.toThrow(ForbiddenException);
    });

    it('should throw ForbiddenException when old password is wrong', async () => {
      mockQueryBuilder({ getOne: { id: '1', passwordHash: bcrypt.hashSync('correct', 10) } });
      await expect(service.changePassword('1', 'wrong', 'new')).rejects.toThrow(ForbiddenException);
    });

    it('should change password successfully', async () => {
      const hashed = bcrypt.hashSync('old', 10);
      const user = { id: '1', passwordHash: hashed };
      mockQueryBuilder({ getOne: user });
      userRepository.save.mockResolvedValue(user);

      const result = await service.changePassword('1', 'old', 'new');

      expect(result).toBe(true);
      expect(userRepository.save).toHaveBeenCalled();
      expect(bcrypt.compareSync('new', user.passwordHash)).toBe(true);
    });
  });

  describe('saveUpdatedUser', () => {
    it('should save and return user', async () => {
      const user = { ...mockSafeUser } as User;
      userRepository.save.mockResolvedValue(user);
      expect(await service.saveUpdatedUser(user)).toEqual(user);
    });
  });

  describe('generateResetPasswordUrl', () => {
    it('should generate url and store token', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue(mockSafeUser);
      redisService.set.mockResolvedValue('OK');

      const result = await service.generateResetPasswordUrl('2');

      expect(redisService.set).toHaveBeenCalledWith(
        RedisKey.forgotPasswordToken(mockSafeUser.email),
        expect.any(String),
        expect.any(Number),
      );
      expect(result).toContain(`${MOCK_FRONTEND_URL}/reset-password?token=`);
      expect(result).toContain(`email=${mockSafeUser.email}`);
    });

    it('should throw NotFoundException when user not found', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockRejectedValue(new NotFoundException());
      await expect(service.generateResetPasswordUrl('999')).rejects.toThrow(NotFoundException);
    });
  });

  describe('validateAndGetUser', () => {
    it('should return user when found', async () => {
      mockQueryBuilder({ getOne: mockSafeUser });
      expect(await service.validateAndGetUser('2')).toEqual(mockSafeUser);
    });

    it('should throw NotFoundException when not found', async () => {
      mockQueryBuilder({ getOne: null });
      await expect(service.validateAndGetUser('999')).rejects.toThrow(NotFoundException);
    });

    it('should include deleted users when includeDeleted is true', async () => {
      const chain = mockQueryBuilder({ getOne: mockSafeUser });
      await service.validateAndGetUser('2', true);
      expect(chain.withDeleted).toHaveBeenCalled();
    });
  });

  describe('isExistUser', () => {
    it('should return true when exists', async () => {
      userRepository.exists.mockResolvedValue(true);
      expect(await service.isExistUser('1')).toBe(true);
      expect(userRepository.exists).toHaveBeenCalledWith({ where: { id: '1' } });
    });

    it('should return false when not exists', async () => {
      userRepository.exists.mockResolvedValue(false);
      expect(await service.isExistUser('1')).toBe(false);
    });
  });

  describe('validateUserManager', () => {
    it('should return when current user is the target user', async () => {
      await expect(service.validateUserManager(mockJwtPayload, mockJwtPayload.id)).resolves.toBeUndefined();
    });

    it('should return when current user is SUPER_ADMIN', async () => {
      await expect(service.validateUserManager(mockJwtPayload, '999')).resolves.toBeUndefined();
    });

    it('should throw ForbiddenException when current user is USER', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue({ ...mockSafeUser, parentId: '999' });
      await expect(
        service.validateUserManager({ ...mockJwtPayload, id: '3', role: UserRoleEnum.USER }, '2'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw ForbiddenException when admin is not the parent', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue({ ...mockSafeUser, parentId: '999' });
      await expect(
        service.validateUserManager({ ...mockJwtPayload, id: '3', role: UserRoleEnum.ADMIN }, '2'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should pass when admin is the parent', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue({ ...mockSafeUser, parentId: '3' });
      await expect(
        service.validateUserManager({ ...mockJwtPayload, id: '3', role: UserRoleEnum.ADMIN }, '2'),
      ).resolves.toBeUndefined();
    });
  });

  describe('validateManagerAndGet', () => {
    it('should return user when current user is the target user', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue(mockSafeUser);
      await expect(service.validateManagerAndGet({ ...mockJwtPayload, id: '2' }, '2')).resolves.toEqual(mockSafeUser);
    });

    it('should return user when current user is SUPER_ADMIN', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue(mockSafeUser);
      await expect(service.validateManagerAndGet(mockJwtPayload, '2')).resolves.toEqual(mockSafeUser);
    });

    it('should throw ForbiddenException when current user is USER', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue({ ...mockSafeUser, parentId: '999' });
      await expect(
        service.validateManagerAndGet({ ...mockJwtPayload, id: '3', role: UserRoleEnum.USER }, '2'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw ForbiddenException when admin is not the parent', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue({ ...mockSafeUser, parentId: '999' });
      await expect(
        service.validateManagerAndGet({ ...mockJwtPayload, id: '3', role: UserRoleEnum.ADMIN }, '2'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should return user when admin is the parent', async () => {
      const parentUser = { ...mockSafeUser, parentId: '3' };
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue(parentUser);
      await expect(
        service.validateManagerAndGet({ ...mockJwtPayload, id: '3', role: UserRoleEnum.ADMIN }, '2'),
      ).resolves.toEqual(parentUser);
    });
  });

  describe('getIdAndManagerIds', () => {
    it('should return only super admin id when user is SUPER_ADMIN', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue({
        ...mockSafeUser,
        role: UserRoleEnum.SUPER_ADMIN,
      });
      jest.spyOn(service, 'getSuperAdminId').mockResolvedValue('1');
      expect(await service.getIdAndManagerIds('2')).toEqual(['1']);
    });

    it('should return super admin and user id when no parent or parent is super admin', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue({ ...mockSafeUser, parentId: null });
      jest.spyOn(service, 'getSuperAdminId').mockResolvedValue('1');
      expect(await service.getIdAndManagerIds('2')).toEqual(['1', '2']);
    });

    it('should return super admin, parent and user id', async () => {
      jest.spyOn(service, 'validateAndGetUser').mockResolvedValue({ ...mockSafeUser, parentId: '5' });
      jest.spyOn(service, 'getSuperAdminId').mockResolvedValue('1');
      expect(await service.getIdAndManagerIds('2')).toEqual(['1', '5', '2']);
    });
  });

  describe('getDirectChildIds', () => {
    it('should return array of child ids', async () => {
      mockQueryBuilder({ getMany: [{ id: '3' }, { id: '4' }] });
      expect(await service.getDirectChildIds('1')).toEqual(['3', '4']);
    });
  });

  describe('isDeleted', () => {
    it('should return true when redis cache says deleted', async () => {
      redisService.hgetex.mockResolvedValue('1');
      expect(await service.isDeleted('2')).toBe(true);
    });

    it('should return false when redis cache says not deleted', async () => {
      redisService.hgetex.mockResolvedValue('0');
      expect(await service.isDeleted('2')).toBe(false);
    });

    it('should query db and cache when redis miss, and return true if deleted', async () => {
      redisService.hgetex.mockResolvedValue(null);
      mockQueryBuilder({ getRawOne: { deletedAt: new Date().toISOString() } });
      redisService.hsetex.mockResolvedValue(1);

      const result = await service.isDeleted('2');

      expect(result).toBe(true);
      expect(redisService.hsetex).toHaveBeenCalledWith('user-deleted', '2', 1, 3 * 60 * 60);
    });

    it('should query db and cache when redis miss, and return false if not deleted', async () => {
      redisService.hgetex.mockResolvedValue(null);
      mockQueryBuilder({ getRawOne: { deletedAt: null } });
      redisService.hsetex.mockResolvedValue(1);

      const result = await service.isDeleted('2');

      expect(result).toBe(false);
      expect(redisService.hsetex).toHaveBeenCalledWith('user-deleted', '2', 0, 3 * 60 * 60);
    });

    it('should throw NotFoundException when user not found in db', async () => {
      redisService.hgetex.mockResolvedValue(null);
      mockQueryBuilder({ getRawOne: null });
      await expect(service.isDeleted('999')).rejects.toThrow(NotFoundException);
    });
  });
});
