import { RateLimitService } from '@/rate-limit/rate-limit.service';
import { RedisPipelineMock, RedisServiceMock } from '@/redis/constants/redis.data.mock';
import { RedisService } from '@/redis/redis.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { UserRoleEnum, UserStatusEnum } from '@/users/constants/user.data';
import { UserService } from '@/users/user.service';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { JwtPayload, RefreshPayload, RegisterUserData } from './constants/auth.data';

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

type RedisServiceMock1 = RedisServiceMock & {
  hsetIfExist: jest.Mock<Promise<number>, [string, string, string | number]>;
};

const mockPushEvent = jest.fn();
const mockSendEmail = jest.fn();

jest.mock('@/shared/utils/event.util', () => ({
  EventUtil: {
    pushEvent: (...args: unknown[]): unknown => mockPushEvent(...args),
  },
}));

jest.mock('@/shared/email/email.util.ts', () => ({
  sendEmail: (...args: unknown[]): unknown => mockSendEmail(...args),
}));

describe('AuthService', () => {
  let service: AuthService;
  let redisService: RedisServiceMock1;
  let configService: { get: jest.Mock; getOrThrow: jest.Mock };
  let eventEmitter: { emit: jest.Mock };
  let userService: {
    findByEmail: jest.Mock;
    findById: jest.Mock;
    isDeleted: jest.Mock;
    createUser: jest.Mock;
    saveUpdatedUser: jest.Mock;
  };
  let rateLimitService: { isAllowed: jest.Mock };
  let jwtService: {
    verifyAsync: jest.Mock<Promise<JwtPayload | RefreshPayload>, [string, ...unknown[]]>;
    sign: jest.Mock<string, [JwtPayload | RefreshPayload, ...unknown[]]>;
  };
  let module: TestingModule;

  const mockJwtPayload: JwtPayload = {
    id: '1',
    email: 'admin@example.com',
    role: UserRoleEnum.SUPER_ADMIN,
    status: UserStatusEnum.ACTIVE,
  };

  const mockUser = {
    id: '1',
    email: 'test@example.com',
    name: 'Test User',
    parentId: null,
    role: UserRoleEnum.USER,
    status: UserStatusEnum.ACTIVE,
    passwordHash: bcrypt.hashSync('correct-password', 10),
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
    redisService = {
      get: jest.fn<Promise<string | null>, [string]>(),
      set: jest.fn<Promise<unknown>, [string, string, ...unknown[]]>(),
      del: jest.fn<Promise<unknown>, [string]>(),
      hgetex: jest.fn<Promise<unknown>, [string, string, number]>(),
      hsetex: jest.fn<Promise<unknown>, [string, string, number, Record<string, unknown>]>(),
      hgetallEx: jest.fn<Promise<Record<string, unknown>>, [string, number]>(),
      hsetIfExist: jest.fn<Promise<number>, [string, string, string | number]>(),
      redisClient: {
        hdel: jest.fn<Promise<unknown>, [string, ...string[]]>(),
        eval: jest.fn<Promise<unknown>, [string, number, ...unknown[]]>(),
        hset: jest.fn<Promise<unknown>, [string, Record<string, unknown>]>(),
        hgetall: jest.fn<Promise<Record<string, unknown>>, [string]>(),
        expiretime: jest.fn<Promise<number>, [string]>(),
        pipeline: jest.fn<RedisPipelineMock, []>().mockReturnValue(pipelineMock),
      },
      publish: jest.fn<Promise<unknown>, [string, string]>(),
    };

    configService = {
      get: jest.fn().mockImplementation((key: string, defaultValue?: unknown) => {
        if (key === 'RESISTER_OTP_TTL') return 900;
        if (key === 'EMAIL_TOKEN_RESET_PASSWORD_TTL') return 1800;
        return defaultValue;
      }),
      getOrThrow: jest.fn().mockImplementation((key: string) => {
        if (key === 'JWT_REFRESH_SECRET') return 'secret';
        if (key === 'JWT_REFRESH_EXPIRES_IN') return 900;
        if (key === 'FRONTEND_URL') return 'http://localhost:8080';
        return undefined;
      }),
    };

    eventEmitter = { emit: jest.fn() };

    userService = {
      findByEmail: jest.fn(),
      findById: jest.fn(),
      isDeleted: jest.fn(),
      createUser: jest.fn(),
      saveUpdatedUser: jest.fn(),
    };

    rateLimitService = { isAllowed: jest.fn() };

    jwtService = {
      sign: jest.fn<string, [JwtPayload | RefreshPayload, ...unknown[]]>().mockReturnValue('signed-token'),
      verifyAsync: jest.fn<Promise<JwtPayload | RefreshPayload>, [string, ...unknown[]]>(),
    };

    module = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UserService, useValue: userService },
        { provide: JwtService, useValue: jwtService },
        { provide: RedisService, useValue: redisService },
        { provide: ConfigService, useValue: configService },
        { provide: EventEmitter2, useValue: eventEmitter },
        { provide: RateLimitService, useValue: rateLimitService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    service.onModuleInit();

    mockPushEvent.mockClear();
    mockSendEmail.mockClear();
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // ---------------------------------------------------------------
  // verifyJwt
  // ---------------------------------------------------------------
  describe('verifyJwt', () => {
    it('should return null when token is invalid or expired', async () => {
      jwtService.verifyAsync.mockRejectedValue(new Error('Invalid or expired token'));
      const result = await service.verifyJwt('invalid-token');
      expect(result).toBe(null);
    });

    it('should return null when user is deleted', async () => {
      jwtService.verifyAsync.mockResolvedValue(mockJwtPayload);
      userService.isDeleted.mockResolvedValue(true);
      const result = await service.verifyJwt('valid-token');
      expect(result).toBe(null);
    });

    it('should return jwtPayload when verified', async () => {
      jwtService.verifyAsync.mockResolvedValue(mockJwtPayload);
      userService.isDeleted.mockResolvedValue(false);
      const result = await service.verifyJwt('valid-token');
      expect(result).toEqual(mockJwtPayload);
    });
  });

  // ---------------------------------------------------------------
  // login
  // ---------------------------------------------------------------
  describe('login', () => {
    it('should throw UnauthorizedException when password too long', async () => {
      const longPassword = 'a'.repeat(65);
      await expect(service.login('test@example.com', longPassword)).rejects.toThrow(
        new HttpException(ExceptionMessages.WRONG_EMAIL_PASSWORD, HttpStatus.UNAUTHORIZED),
      );
      expect(userService.findByEmail).not.toHaveBeenCalled();
    });

    it('should throw UnauthorizedException when user not found', async () => {
      userService.findByEmail.mockResolvedValue(null);
      await expect(service.login('notfound@example.com', 'password')).rejects.toThrow(
        new HttpException(ExceptionMessages.WRONG_EMAIL_PASSWORD, HttpStatus.UNAUTHORIZED),
      );
    });

    it('should throw UnauthorizedException when password is wrong', async () => {
      userService.findByEmail.mockResolvedValue(mockUser);
      await expect(service.login(mockUser.email, 'wrong-password')).rejects.toThrow(UnauthorizedException);
    });

    it('should throw BadRequestException when user must change password first', async () => {
      const forceChangeUser = { ...mockUser, status: UserStatusEnum.FORCE_CHANGE };
      userService.findByEmail.mockResolvedValue(forceChangeUser);
      await expect(service.login(forceChangeUser.email, 'correct-password')).rejects.toThrow(
        new BadRequestException(ExceptionMessages.MUST_CHANGE_PASSWORD_FIRST),
      );
    });

    it('should return tokens and safe user on success', async () => {
      userService.findByEmail.mockResolvedValue(mockUser);
      jwtService.sign.mockReturnValueOnce('refresh-token').mockReturnValueOnce('access-token');

      const result = await service.login(mockUser.email, 'correct-password');

      expect(jwtService.sign).toHaveBeenCalledTimes(2);

      expect(jwtService.sign).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ id: mockUser.id, jti: expect.any(String) as string }),
        { secret: 'secret', expiresIn: 900 },
      );

      expect(redisService.set).toHaveBeenCalledWith(expect.stringMatching(/^refresh:.+/), mockUser.id, 900);

      expect(result).toEqual({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
        user: {
          id: mockUser.id,
          email: mockUser.email,
          name: mockUser.name,
          parentId: mockUser.parentId,
          role: mockUser.role,
          status: mockUser.status,
        },
      });
    });
  });

  // ---------------------------------------------------------------
  // refresh
  // ---------------------------------------------------------------
  describe('refresh', () => {
    const refreshPayload: RefreshPayload = { id: '1', jti: 'jti-123' };

    it('should throw UnauthorizedException when refresh token invalid', async () => {
      jwtService.verifyAsync.mockRejectedValue(new Error('invalid'));
      await expect(service.refresh('bad-token')).rejects.toThrow(
        new UnauthorizedException(ExceptionMessages.INVALID_REFRESH_TOKEN),
      );
    });

    it('should throw UnauthorizedException when refresh token not in redis', async () => {
      jwtService.verifyAsync.mockResolvedValue(refreshPayload);
      redisService.get.mockResolvedValue(null);
      await expect(service.refresh('valid-token')).rejects.toThrow(
        new UnauthorizedException(ExceptionMessages.REFRESH_TOKEN_REVOKED),
      );
    });

    it('should throw UnauthorizedException when userId mismatch', async () => {
      jwtService.verifyAsync.mockResolvedValue(refreshPayload);
      redisService.get.mockResolvedValue('different-id');
      await expect(service.refresh('valid-token')).rejects.toThrow(
        new UnauthorizedException(ExceptionMessages.REFRESH_TOKEN_REVOKED),
      );
    });

    it('should throw HttpException 429 when rate limited', async () => {
      jwtService.verifyAsync.mockResolvedValue(refreshPayload);
      redisService.get.mockResolvedValue(refreshPayload.id);
      rateLimitService.isAllowed.mockResolvedValue(false);
      await expect(service.refresh('valid-token')).rejects.toThrow(
        new HttpException(ExceptionMessages.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS),
      );
    });

    it('should throw UnauthorizedException when user not found', async () => {
      jwtService.verifyAsync.mockResolvedValue(refreshPayload);
      redisService.get.mockResolvedValue(refreshPayload.id);
      rateLimitService.isAllowed.mockResolvedValue(true);
      userService.findById.mockResolvedValue(null);
      await expect(service.refresh('valid-token')).rejects.toThrow(
        new UnauthorizedException(ExceptionMessages.INVALID_REFRESH_TOKEN),
      );
    });

    it('should rotate refresh token on success', async () => {
      jwtService.verifyAsync.mockResolvedValue(refreshPayload);
      redisService.get.mockResolvedValue(refreshPayload.id);
      rateLimitService.isAllowed.mockResolvedValue(true);
      userService.findById.mockResolvedValue(mockUser);
      jwtService.sign.mockReturnValueOnce('new-access-token').mockReturnValueOnce('new-refresh-token');

      const result = await service.refresh('valid-token');

      expect(redisService.del).toHaveBeenCalledWith(`refresh:${refreshPayload.jti}`);
      expect(result).toEqual({
        accessToken: 'new-access-token',
        refreshToken: 'new-refresh-token',
      });
      expect(redisService.set).toHaveBeenCalledTimes(1);
      expect(jwtService.sign).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ id: mockUser.id, jti: expect.any(String) as string }),
        { secret: 'secret', expiresIn: 900 },
      );

      // sign.mock.calls đã typed → không cần cast
      const newRefreshPayload = jwtService.sign.mock.calls[1][0];
      if (!('jti' in newRefreshPayload)) {
        throw new Error('Expected refresh payload with jti');
      }
      expect(newRefreshPayload.id).toBe(mockUser.id);
      expect(newRefreshPayload.jti).not.toBe(refreshPayload.jti);
      expect(redisService.set).toHaveBeenCalledWith(`refresh:${newRefreshPayload.jti}`, mockUser.id, 900);
    });
  });

  // ---------------------------------------------------------------
  // logout
  // ---------------------------------------------------------------
  describe('logout', () => {
    it('should delete refresh token from redis', async () => {
      jwtService.verifyAsync.mockResolvedValue({ id: '1', jti: 'jti-123' });
      await service.logout('valid-token');
      expect(redisService.del).toHaveBeenCalledWith('refresh:jti-123');
    });

    it('should silently ignore invalid token', async () => {
      jwtService.verifyAsync.mockRejectedValue(new Error('invalid'));
      await expect(service.logout('bad-token')).resolves.toBeUndefined();
      expect(redisService.del).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------
  // sendOtp
  // ---------------------------------------------------------------
  describe('sendOtp', () => {
    it('should throw ConflictException when email already in use', async () => {
      redisService.redisClient.expiretime.mockResolvedValue(-1);
      userService.findByEmail.mockResolvedValue(mockUser);
      await expect(service.sendOtp(mockUser.email)).rejects.toThrow(
        new ConflictException(ExceptionMessages.EMAIL_ALREADY_IN_USE),
      );
    });

    it('should throw HttpException 429 when OTP requested too recently', async () => {
      // TTL=900s, key còn 870s → đã trôi 30s < 60s → quá gần
      const now = Date.now() / 1000;
      redisService.redisClient.expiretime.mockResolvedValue(now + 870);
      userService.findByEmail.mockResolvedValue(null);
      await expect(service.sendOtp('new@example.com')).rejects.toThrow(HttpException);
      expect(redisService.redisClient.pipeline().exec).not.toHaveBeenCalled();
    });

    it('should save OTP to redis and send email', async () => {
      const pipeline = redisService.redisClient.pipeline();
      redisService.redisClient.expiretime.mockResolvedValue(-1);
      userService.findByEmail.mockResolvedValue(null);

      await service.sendOtp('new@example.com');

      expect(pipeline.hset).toHaveBeenCalledWith(
        'otp:new@example.com',
        expect.objectContaining({ remainRetry: 3, otp: expect.any(String) as string }),
      );
      expect(pipeline.expire).toHaveBeenCalledWith('otp:new@example.com', 900);
      expect(pipeline.exec).toHaveBeenCalled();
      expect(mockSendEmail).toHaveBeenCalledWith(eventEmitter, expect.objectContaining({ to: 'new@example.com' }));
    });
  });

  // ---------------------------------------------------------------
  // register
  // ---------------------------------------------------------------
  describe('register', () => {
    const registerDto: RegisterUserData = {
      email: 'new@example.com',
      otp: '123456',
      password: 'password123',
      name: 'New User',
    };

    const redisKey = `otp:${registerDto.email}`;

    it('should throw OTP_EXPIRED when key is missing', async () => {
      redisService.redisClient.hgetall.mockResolvedValue({});
      await expect(service.register(registerDto)).rejects.toThrow(
        new BadRequestException(ExceptionMessages.OTP_EXPIRED),
      );
      expect(redisService.del).not.toHaveBeenCalled();
      expect(redisService.hsetIfExist).not.toHaveBeenCalled();
    });

    it('should decrement remainRetry when OTP is incorrect and retry > 0', async () => {
      redisService.redisClient.hgetall.mockResolvedValue({ otp: '999999', remainRetry: '3' });

      await expect(service.register(registerDto)).rejects.toThrow(
        new BadRequestException(ExceptionMessages.OTP_INCORRECT),
      );

      // decrement 3 → 2
      expect(redisService.hsetIfExist).toHaveBeenCalledWith(redisKey, 'remainRetry', 2);
      expect(redisService.del).not.toHaveBeenCalled();
    });

    it('should delete key when OTP is incorrect and remainRetry reaches 0', async () => {
      redisService.redisClient.hgetall.mockResolvedValue({ otp: '999999', remainRetry: '1' });

      await expect(service.register(registerDto)).rejects.toThrow(
        new BadRequestException(ExceptionMessages.OTP_INCORRECT),
      );

      expect(redisService.del).toHaveBeenCalledWith(redisKey);
      expect(redisService.hsetIfExist).not.toHaveBeenCalled();
    });

    it('should delete key when OTP is incorrect and remainRetry is negative', async () => {
      redisService.redisClient.hgetall.mockResolvedValue({ otp: '999999', remainRetry: '-1' });

      await expect(service.register(registerDto)).rejects.toThrow(
        new BadRequestException(ExceptionMessages.OTP_INCORRECT),
      );

      expect(redisService.del).toHaveBeenCalledWith(redisKey);
      expect(redisService.hsetIfExist).not.toHaveBeenCalled();
    });

    it('should delete key when OTP is incorrect and remainRetry is missing', async () => {
      redisService.redisClient.hgetall.mockResolvedValue({ otp: '999999' });

      await expect(service.register(registerDto)).rejects.toThrow(
        new BadRequestException(ExceptionMessages.OTP_INCORRECT),
      );

      // remainRetry undefined → Number(undefined || 0) - 1 = -1 ≤ 0 → del
      expect(redisService.del).toHaveBeenCalledWith(redisKey);
      expect(redisService.hsetIfExist).not.toHaveBeenCalled();
    });

    it('should create user, delete OTP key, push event and return safe user', async () => {
      redisService.redisClient.hgetall.mockResolvedValue({ otp: '123456', remainRetry: '3' });
      userService.createUser.mockResolvedValue({
        ...mockUser,
        id: '2',
        email: registerDto.email,
        name: registerDto.name,
      });

      const result = await service.register(registerDto);

      expect(userService.createUser).toHaveBeenCalledWith(
        expect.objectContaining({ email: registerDto.email, role: UserRoleEnum.USER }),
        null,
      );
      expect(redisService.del).toHaveBeenCalledWith(redisKey);
      expect(mockPushEvent).toHaveBeenCalledWith(
        eventEmitter,
        expect.objectContaining({ type: expect.any(String) as string }),
        '2',
      );
      expect(result).toEqual({
        id: '2',
        email: registerDto.email,
        name: registerDto.name,
        parentId: mockUser.parentId,
        role: mockUser.role,
        status: mockUser.status,
      });
    });

    it('should default role to USER when role not provided', async () => {
      redisService.redisClient.hgetall.mockResolvedValue({ otp: '123456', remainRetry: '3' });
      userService.createUser.mockResolvedValue({ ...mockUser, id: '3' });

      await service.register({ ...registerDto, role: undefined });

      expect(userService.createUser).toHaveBeenCalledWith(expect.objectContaining({ role: UserRoleEnum.USER }), null);
    });

    it('should use provided role when given', async () => {
      redisService.redisClient.hgetall.mockResolvedValue({ otp: '123456', remainRetry: '3' });
      userService.createUser.mockResolvedValue({ ...mockUser, id: '4' });

      await service.register({ ...registerDto, role: UserRoleEnum.SUPER_ADMIN });

      expect(userService.createUser).toHaveBeenCalledWith(
        expect.objectContaining({ role: UserRoleEnum.SUPER_ADMIN }),
        null,
      );
    });
  });

  // ---------------------------------------------------------------
  // forgotPassword
  // ---------------------------------------------------------------
  describe('forgotPassword', () => {
    it('should throw NotFoundException when email not found', async () => {
      userService.findByEmail.mockResolvedValue(null);
      await expect(service.forgotPassword('none@example.com')).rejects.toThrow(
        new NotFoundException(ExceptionMessages.EMAIL_NOT_FOUND),
      );
    });

    it('should throw HttpException 429 when requested too recently', async () => {
      userService.findByEmail.mockResolvedValue(mockUser);
      const now = Date.now() / 1000;
      // TTL=1800s, key còn 1750s → đã trôi 50s < 60s → quá gần
      redisService.redisClient.expiretime.mockResolvedValue(now + 1750);
      await expect(service.forgotPassword(mockUser.email)).rejects.toThrow(HttpException);
      expect(redisService.set).not.toHaveBeenCalled();
    });

    it('should save token to redis and send email', async () => {
      userService.findByEmail.mockResolvedValue(mockUser);
      redisService.redisClient.expiretime.mockResolvedValue(-1);

      await service.forgotPassword(mockUser.email);

      expect(redisService.set).toHaveBeenCalledWith(`token:${mockUser.email}`, expect.any(String), 1800);
      expect(mockSendEmail).toHaveBeenCalledWith(
        eventEmitter,
        expect.objectContaining({
          to: mockUser.email,
          templateContext: expect.objectContaining({
            resetUrl: expect.stringContaining('http://localhost:8080/reset-password?token=') as string,
          }) as unknown,
        }),
      );
    });
  });

  // ---------------------------------------------------------------
  // resetPassword
  // ---------------------------------------------------------------
  describe('resetPassword', () => {
    it('should throw NotFoundException when user not found', async () => {
      userService.findByEmail.mockResolvedValue(null);
      await expect(service.resetPassword('none@example.com', 'newPass', 'token')).rejects.toThrow(
        new NotFoundException(ExceptionMessages.EMAIL_NOT_FOUND),
      );
    });

    it('should throw BadRequestException when token expired', async () => {
      userService.findByEmail.mockResolvedValue(mockUser);
      redisService.get.mockResolvedValue(null);
      await expect(service.resetPassword(mockUser.email, 'newPass', 'token')).rejects.toThrow(
        new BadRequestException(ExceptionMessages.TOKEN_EXPIRED),
      );
    });

    it('should throw BadRequestException when token incorrect', async () => {
      userService.findByEmail.mockResolvedValue(mockUser);
      redisService.get.mockResolvedValue('different-token');
      await expect(service.resetPassword(mockUser.email, 'newPass', 'wrong-token')).rejects.toThrow(
        new BadRequestException(ExceptionMessages.TOKEN_INCORRECT),
      );
    });

    it('should update password, reset FORCE_CHANGE status and delete token', async () => {
      const forceChangeUser = { ...mockUser, status: UserStatusEnum.FORCE_CHANGE };
      userService.findByEmail.mockResolvedValue(forceChangeUser);
      redisService.get.mockResolvedValue('valid-token');

      const result = await service.resetPassword(forceChangeUser.email, 'new-password', 'valid-token');

      expect(result).toBe(true);
      expect(forceChangeUser.status).toBe(UserStatusEnum.ACTIVE);
      expect(userService.saveUpdatedUser).toHaveBeenCalledWith(forceChangeUser);
      expect(redisService.del).toHaveBeenCalledWith(`token:${forceChangeUser.email}`);
      // Password phải được hash, không lưu plaintext
      expect(forceChangeUser.passwordHash).not.toBe('new-password');
      expect(bcrypt.compareSync('new-password', forceChangeUser.passwordHash)).toBe(true);
    });
  });
});
