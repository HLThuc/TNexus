// src/auth/auth.service.ts
import { EmailForgotPassword, EmailOtp, EmailTemplateTypeEnum } from '@/email/constants/email.data';
import { EmailQueueService } from '@/queue/email-queues/email-queue.service';
import { RateLimitService } from '@/rate-limit/rate-limit.service';
import { RedisService } from '@/redis/redis.service';
import { UserStatusEnum } from '@/users/constants/user.data';
import { User } from '@/users/entities/user.entity';
import { UserService } from '@/users/user.service';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { randomBytes, randomUUID } from 'crypto';
import { JwtFullData, JwtPayload, RefreshPayload } from './constants/auth.data';
import { LoginResponse, registerUserDto, SafeUser } from './dto/auth.dto';

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly luaSaveIfAlive = `
    if redis.call('EXISTS', KEYS[1]) == 1 then
      return redis.call('HSET', KEYS[1], ARGV[1], ARG[2])
    else
        return 0
    end
  `;
  private jwtRefreshSecret: string = '';
  private jwtRefreshExpiresIn: number = 0;
  private frontEndUrl: string = '';
  constructor(
    private readonly usersService: UserService,
    private readonly jwtService: JwtService,
    private readonly redisService: RedisService,
    private readonly emailQueueService: EmailQueueService,
    private readonly configService: ConfigService,
    private readonly rateLimitService: RateLimitService,
  ) {}

  onModuleInit() {
    this.jwtRefreshSecret = this.configService.getOrThrow<string>('JWT_REFRESH_SECRET');
    this.jwtRefreshExpiresIn = +this.configService.getOrThrow<number>('JWT_REFRESH_EXPIRES_IN');
    this.frontEndUrl = this.configService.getOrThrow<string>('FRONTEND_URL');
  }

  private generateOtp(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  async verifyJwt(jwt: string): Promise<JwtFullData | null> {
    try {
      const payload: JwtFullData = await this.jwtService.verifyAsync(jwt);
      const isDeleted = await this.usersService.isDeleted(payload.id);
      if (isDeleted) {
        throw new UnauthorizedException('user has been delete');
      }
      return payload;
    } catch {
      return null;
    }
  }

  async validateAndGetUser(email: string, pass: string): Promise<any> {
    const user = await this.usersService.findByEmail(email);

    if (user && bcrypt.compareSync(pass, user.passwordHash)) {
      delete (user as Partial<User>).passwordHash;
      return user;
    }
    return null;
  }

  async login(email: string, password: string): Promise<LoginResponse> {
    const user = await this.usersService.findByEmail(email);
    if (!user) {
      throw new HttpException('wrong email or password', HttpStatus.UNAUTHORIZED);
    }
    if (bcrypt.compareSync(password, user.passwordHash)) {
      if (user.status === UserStatusEnum.FORCE_CHANGE) {
        throw new BadRequestException(
          'You should change your password after the account is initialized for the first time.',
        );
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
      await this.redisService.set(`refresh:${refreshPayload.jti}`, user.id, this.jwtRefreshExpiresIn);
      const accessToken = this.jwtService.sign(payload);
      delete (user as Partial<User>).passwordHash;
      return {
        accessToken,
        refreshToken,
        user,
      };
    }
    throw new HttpException('wrong email or password', HttpStatus.UNAUTHORIZED);
  }

  async refresh(refreshToken: string): Promise<{ accessToken: string; refreshToken: string }> {
    let payload: RefreshPayload;
    try {
      payload = await this.jwtService.verifyAsync(refreshToken, {
        secret: this.jwtRefreshSecret,
      });
    } catch {
      throw new HttpException('invalid refresh token', HttpStatus.UNAUTHORIZED);
    }

    const userId = await this.redisService.get(`refresh:${payload.jti}`);
    if (!userId || userId !== payload.id) {
      throw new HttpException('refresh token revoked', HttpStatus.UNAUTHORIZED);
    }

    await this.redisService.del(`refresh:${payload.jti}`);
    const user = await this.usersService.findById(userId);
    if (!user) throw new HttpException('user not found', HttpStatus.UNAUTHORIZED);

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
    await this.redisService.set(`refresh:${refreshPayload.jti}`, user.id, this.jwtRefreshExpiresIn);

    return { accessToken, refreshToken: newRefreshToken };
  }

  async logout(refreshToken: string): Promise<void> {
    try {
      const payload = await this.jwtService.verifyAsync<RefreshPayload>(refreshToken, {
        secret: this.jwtRefreshSecret,
      });
      await this.redisService.del(`refresh:${payload.jti}`);
    } catch {
      //
    }
  }

  async sendOtp(email: string): Promise<void> {
    const redisKey = `otp:${email}`;
    const allowed = await this.rateLimitService.isAllowed(redisKey, 1, 60);
    if (!allowed) {
      throw new HttpException('too many request', HttpStatus.TOO_MANY_REQUESTS);
    }
    const otp = this.generateOtp();
    const TTL_SECONDS = 300; // 5 minute
    // Save OTP to Redis with TTL 300s
    const data = { otp, remainRetry: 3 };
    await this.redisService.redisClient.pipeline().hset(redisKey, data).expire(redisKey, TTL_SECONDS).exec();
    // Send Otp use Email via Resend
    const emailData: EmailOtp = {
      subject: 'Your Verification Code',
      templateContext: { otp },
      templateType: EmailTemplateTypeEnum.OTP,
      to: email,
    };
    await this.emailQueueService.addToQueue(emailData);
  }

  async register(data: registerUserDto): Promise<SafeUser> {
    const redisKey = `otp:${data.email}`;
    // Get OTP saving in Redis
    const savedOtp = await this.redisService.redisClient.hgetall(redisKey);
    // if key not found -> OTP has expired or has not been sent
    if (!savedOtp['otp']) {
      const remainRetry = Number(savedOtp['remainRetry']) || 0 - 1;
      if (remainRetry <= 0) {
        await this.redisService.del(redisKey);
      } else {
        await this.redisService.redisClient.eval(this.luaSaveIfAlive, 1, redisKey, 'remainRetry', remainRetry);
      }
      throw new BadRequestException('The OTP has expired or does not exist!');
    }
    if (savedOtp['otp'] !== data.otp) {
      throw new BadRequestException('Incorrect OTP!');
    }
    const newUser = await this.usersService.createUser(data, null);
    await this.redisService.del(redisKey);
    return newUser;
  }

  async forgotPassword(email: string): Promise<void> {
    const user = await this.usersService.findByEmail(email);
    if (!user) {
      throw new HttpException('email not found!', HttpStatus.NOT_FOUND);
    }
    const token = randomBytes(32).toString('hex');
    const redisKey = `token:${email}`;
    const TTL_SECONDS = 300; // 5 minutes
    await this.redisService.set(redisKey, token, TTL_SECONDS);
    const resetUrl = `${this.frontEndUrl}/reset-password?token=${token}&email=${email}`;
    const emailData: EmailForgotPassword = {
      subject: 'Password Reset Request',
      templateContext: { resetUrl },
      templateType: EmailTemplateTypeEnum.FORGOT_PASSWORD,
      to: email,
    };
    await this.emailQueueService.addToQueue(emailData);
  }

  async resetPassword(email: string, newPassword: string, token: string): Promise<boolean> {
    const user = await this.usersService.findByEmail(email);
    if (!user) {
      throw new HttpException('email not found!', HttpStatus.NOT_FOUND);
    }
    const redisKey = `token:${email}`;
    const savedToken = await this.redisService.get(redisKey);
    if (!savedToken) {
      throw new BadRequestException('The token has expired or does not exist!');
    }
    if (savedToken !== token) {
      throw new BadRequestException('Incorrect OTP!');
    }
    if (user.status === UserStatusEnum.FORCE_CHANGE) {
      user.status = UserStatusEnum.ACTIVE;
    }
    const salt = bcrypt.genSaltSync(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);
    user.passwordHash = hashedPassword;
    await this.usersService.saveUpdatedUser(user);
    await this.redisService.del(redisKey);
    return true;
  }
}
