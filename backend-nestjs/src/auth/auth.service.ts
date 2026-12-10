import { EventStatusEnum, EventTypeEnum } from '@/events/constants/event.data';
import { RateLimitService } from '@/rate-limit/rate-limit.service';
import { RedisService } from '@/redis/redis.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { EmailForgotPassword, EmailOtp, EmailTemplateTypeEnum } from '@/shared/email/constants/email.data';
import { sendEmail } from '@/shared/email/email.util';
import { EventUtil } from '@/shared/utils/event.util';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { CreateUserData, UserRoleEnum, UserStatusEnum } from '@/users/constants/user.data';
import { UserService } from '@/users/user.service';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { randomBytes, randomUUID } from 'crypto';
import { JwtFullData, JwtPayload, LoginResponse, RefreshPayload, RegisterUserData } from './constants/auth.data';
import { SafeUser } from './dto/auth.dto';

@Injectable()
export class AuthService implements OnModuleInit {
  /**
   * Lua script to conditionally save data in Redis only if the key exists
   * This is used for updating OTP retry counts without overwriting existing keys
   */
  private readonly luaSaveIfAlive = `
    if redis.call('EXISTS', KEYS[1]) == 1 then
      return redis.call('HSET', KEYS[1], ARGV[1], ARGV[2])
    else
        return 0
    end
  `;
  private jwtRefreshSecret: string = '';
  private jwtRefreshExpiresIn: number = 0;
  private frontEndUrl: string = '';
  private registerOtpTtl: number = 0;
  private emailTokenResetPasswordTtl: number = 0;
  constructor(
    private readonly usersService: UserService,
    private readonly jwtService: JwtService,
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
    private readonly eventEmitter: EventEmitter2,
    private readonly rateLimitService: RateLimitService,
  ) {}

  onModuleInit() {
    this.jwtRefreshSecret = this.configService.getOrThrow<string>('JWT_REFRESH_SECRET');
    this.jwtRefreshExpiresIn = +this.configService.getOrThrow<number>('JWT_REFRESH_EXPIRES_IN');
    this.frontEndUrl = this.configService.getOrThrow<string>('FRONTEND_URL');
    if (this.frontEndUrl[this.frontEndUrl.length - 1] !== '/') this.frontEndUrl += '/';
    this.registerOtpTtl = +this.configService.get<number>('RESISTER_OTP_TTL', 900);
    this.emailTokenResetPasswordTtl = +this.configService.get<number>('EMAIL_TOKEN_RESET_PASSWORD_TTL', 1800);
  }

  /**
   * Generates a random 6-digit OTP for user verification
   */
  private generateOtp(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  /**
   * Verifies JWT token and checks if the user has been deleted
   * @param jwt - The JWT token to verify
   * @returns JwtFullData object or null if invalid
   */
  async verifyJwt(jwt: string): Promise<JwtFullData | null> {
    try {
      const payload: JwtFullData = await this.jwtService.verifyAsync(jwt);
      const isDeleted = await this.usersService.isDeleted(payload.id);
      if (isDeleted) {
        throw new UnauthorizedException(ExceptionMessages.USER_HAS_BEEN_DELETED);
      }
      return payload;
    } catch {
      return null;
    }
  }

  /**
   * Handles user login with email and password
   * @param email - User's email address
   * @param password - Plain text password
   * @returns LoginResponse containing access/refresh tokens and user data
   */
  async login(email: string, password: string): Promise<LoginResponse> {
    if (password.length > 64) {
      throw new HttpException(ExceptionMessages.WRONG_EMAIL_PASSWORD, HttpStatus.UNAUTHORIZED);
    }
    const user = await this.usersService.findByEmail(email);
    if (!user) {
      throw new HttpException(ExceptionMessages.WRONG_EMAIL_PASSWORD, HttpStatus.UNAUTHORIZED);
    }
    if (bcrypt.compareSync(password, user.passwordHash)) {
      if (user.status === UserStatusEnum.FORCE_CHANGE) {
        throw new BadRequestException(ExceptionMessages.MUST_CHANGE_PASSWORD_FIRST);
      }
      const payload: JwtPayload = {
        email: user.email,
        id: user.id,
        role: user.role,
        status: user.status,
      };
      const refreshPayload: RefreshPayload = {
        id: user.id,
        jti: randomUUID(),
      };
      const refreshToken = this.jwtService.sign(refreshPayload, {
        secret: this.jwtRefreshSecret,
        expiresIn: this.jwtRefreshExpiresIn,
      });
      await this.redisService.set(RedisKey.refreshToken(refreshPayload.jti), user.id, this.jwtRefreshExpiresIn);
      const accessToken = this.jwtService.sign(payload);
      const safeUser: SafeUser = {
        id: user.id,
        email: user.email,
        name: user.name,
        parentId: user.parentId,
        role: user.role,
        status: user.status,
      };
      return {
        accessToken,
        refreshToken,
        user: safeUser,
      };
    }
    throw new UnauthorizedException(ExceptionMessages.WRONG_EMAIL_PASSWORD);
  }

  /**
   * Refreshes access token using refresh token
   * @param refreshToken - The refresh token to use for getting a new access token
   * @returns Object containing new access and refresh tokens
   */
  async refresh(refreshToken: string): Promise<{ accessToken: string; refreshToken: string }> {
    let payload: RefreshPayload;
    try {
      payload = await this.jwtService.verifyAsync(refreshToken, {
        secret: this.jwtRefreshSecret,
      });
    } catch {
      throw new UnauthorizedException(ExceptionMessages.INVALID_REFRESH_TOKEN);
    }
    const redisRefreshKey = RedisKey.refreshToken(payload.jti);
    const userId = await this.redisService.get(redisRefreshKey);
    if (!userId || userId !== payload.id) {
      throw new UnauthorizedException(ExceptionMessages.REFRESH_TOKEN_REVOKED);
    }
    const isAllow = await this.rateLimitService.isAllowed(`jwt-refresh:userid:${userId}`, 5, 60);
    if (!isAllow) {
      throw new HttpException(ExceptionMessages.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
    }

    await this.redisService.del(redisRefreshKey);
    const user = await this.usersService.findById(userId);
    if (!user) throw new UnauthorizedException(ExceptionMessages.USER_NOT_FOUND);

    const accessPayload: JwtPayload = { email: user.email, id: user.id, role: user.role, status: user.status };
    const accessToken = this.jwtService.sign(accessPayload);
    const refreshPayload: RefreshPayload = {
      id: user.id,
      jti: randomUUID(),
    };
    const newRefreshToken = this.jwtService.sign(refreshPayload, {
      secret: this.jwtRefreshSecret,
      expiresIn: this.jwtRefreshExpiresIn,
    });
    await this.redisService.set(RedisKey.refreshToken(refreshPayload.jti), user.id, this.jwtRefreshExpiresIn);

    return { accessToken, refreshToken: newRefreshToken };
  }

  /**
   * Logs out a user
   * @param refreshToken - The refresh token to invalidate
   */
  async logout(refreshToken: string): Promise<void> {
    try {
      const payload = await this.jwtService.verifyAsync<RefreshPayload>(refreshToken, {
        secret: this.jwtRefreshSecret,
      });
      await this.redisService.del(RedisKey.refreshToken(payload.jti));
    } catch {
      //
    }
  }

  /**
   * Sends OTP to user's email for verification
   * @param email - User's email address
   */
  async sendOtp(email: string): Promise<void> {
    const ttlSecond = this.registerOtpTtl;
    const redisKey = RedisKey.registerEmailOtp(email);
    const expiredAt = await this.redisService.redisClient.expiretime(redisKey);
    const elapsedTime = expiredAt - Date.now() / 1000;
    if (elapsedTime > 0 && ttlSecond - elapsedTime < 60) {
      const remainTime = 60 - (ttlSecond - elapsedTime);
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: 'You have requested an OTP too recently. Please try again later.',
          data: { remainTime },
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const user = await this.usersService.findByEmail(email);
    if (user) {
      throw new ConflictException(ExceptionMessages.EMAIL_ALREADY_IN_USE);
    }
    const otp = this.generateOtp();
    const data = { otp, remainRetry: 3 };
    await this.redisService.redisClient.pipeline().hset(redisKey, data).expire(redisKey, ttlSecond).exec();
    // Send Otp use Email via Resend
    const emailData: EmailOtp = {
      subject: 'Your Verification Code',
      templateContext: { otp },
      templateType: EmailTemplateTypeEnum.OTP,
      to: email,
    };
    sendEmail(this.eventEmitter, emailData);
  }

  /**
   * Registers a new user using OTP verification
   * @param data - Registration data including email, password and OTP
   * @returns SafeUser object with registered user details
   */
  async register(data: RegisterUserData): Promise<SafeUser> {
    const redisKey = RedisKey.registerEmailOtp(data.email);
    // Get OTP saving in Redis
    const savedOtp = await this.redisService.redisClient.hgetall(redisKey);
    // if key not found -> OTP has expired or has not been sent
    if (!savedOtp['otp']) {
      throw new BadRequestException(ExceptionMessages.OTP_EXPIRED);
    }
    if (savedOtp['otp'] !== data.otp) {
      const remainRetry = Number(savedOtp['remainRetry'] || 0) - 1;
      if (remainRetry <= 0) {
        await this.redisService.del(redisKey);
      } else {
        await this.redisService.redisClient.eval(this.luaSaveIfAlive, 1, redisKey, 'remainRetry', remainRetry);
      }
      throw new BadRequestException(ExceptionMessages.OTP_INCORRECT);
    }
    const userData: CreateUserData = {
      ...data,
      role: data.role || UserRoleEnum.USER,
    };
    const newUser = await this.usersService.createUser(userData, null);
    await this.redisService.del(redisKey);
    EventUtil.pushEvent(
      this.eventEmitter,
      {
        type: EventTypeEnum.USER_CREATED,
        detail: { name: newUser.name, email: newUser.email },
        message: 'a newly registered user',
        status: EventStatusEnum.ACTIVE,
      },
      newUser.id,
    );
    return {
      id: newUser.id,
      email: newUser.email,
      name: newUser.name,
      parentId: newUser.parentId,
      role: newUser.role,
      status: newUser.status,
    };
  }

  /**
   * Sends password reset token to user's email
   * @param email - User's email address
   */
  async forgotPassword(email: string): Promise<void> {
    const ttlSecond = this.emailTokenResetPasswordTtl;
    const redisKey = RedisKey.forgotPasswordToken(email);
    const user = await this.usersService.findByEmail(email);
    if (!user) {
      throw new NotFoundException(ExceptionMessages.EMAIL_NOT_FOUND);
    }
    const expiredAt = await this.redisService.redisClient.expiretime(redisKey);
    const elapsedTime = expiredAt - Date.now() / 1000;
    if (elapsedTime > 0 && ttlSecond - elapsedTime < 60) {
      const remainTime = 60 - (ttlSecond - elapsedTime);
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: 'Too many requests. Please try again in a minute.',
          data: { remainTime },
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const token = randomBytes(32).toString('hex');
    await this.redisService.set(redisKey, token, ttlSecond);
    const resetUrl = `${this.frontEndUrl}reset-password?token=${token}&email=${email}`;
    const emailData: EmailForgotPassword = {
      subject: 'Password Reset Request',
      templateContext: { resetUrl },
      templateType: EmailTemplateTypeEnum.FORGOT_PASSWORD,
      to: email,
    };
    sendEmail(this.eventEmitter, emailData);
  }

  /**
   * Resets user password using token from forgot password flow
   * @param email - User's email address
   * @param newPassword - New password to set
   * @param token - Reset token from email
   * @returns Boolean indicating success
   */
  async resetPassword(email: string, newPassword: string, token: string): Promise<boolean> {
    const user = await this.usersService.findByEmail(email);
    if (!user) {
      throw new NotFoundException(ExceptionMessages.EMAIL_NOT_FOUND);
    }
    const redisKey = RedisKey.forgotPasswordToken(email);
    const savedToken = await this.redisService.get(redisKey);
    if (!savedToken) {
      throw new BadRequestException(ExceptionMessages.TOKEN_EXPIRED);
    }
    if (savedToken !== token) {
      throw new BadRequestException(ExceptionMessages.TOKEN_INCORRECT);
    }
    if (user.status === UserStatusEnum.FORCE_CHANGE) {
      user.status = UserStatusEnum.ACTIVE;
    }
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);
    user.passwordHash = hashedPassword;
    await this.usersService.saveUpdatedUser(user);
    await this.redisService.del(redisKey);
    return true;
  }
}
