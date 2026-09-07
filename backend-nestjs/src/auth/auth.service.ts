// src/auth/auth.service.ts
import { EmailService } from '@/email/email.service';
import { FORGOT_PASSWORD_EMAIL_TEMPLATE } from '@/email/templates/forgot-password.template';
import { OTP_EMAIL_TEMPLATE } from '@/email/templates/otp.template';
import { RedisService } from '@/redis/redis.service';
import { User } from '@/users/entities/user.entity';
import { UserService } from '@/users/user.service';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { Repository } from 'typeorm';
import { JwtPayload } from './constants/auth.data';
import { LoginResponse, registerUserDto, SafeUser } from './dto/auth.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UserService,
    private readonly jwtService: JwtService,
    private readonly redisService: RedisService,
    private readonly emailService: EmailService,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  private generateOtp(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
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
      throw new HttpException(
        'wrong email or password',
        HttpStatus.UNAUTHORIZED,
      );
    }
    if (bcrypt.compareSync(password, user.passwordHash)) {
      const payload: JwtPayload = {
        email: user.email,
        id: user.id,
        role: user.role,
        status: user.status,
      };
      const jwt = this.jwtService.sign(payload);
      delete (user as Partial<User>).passwordHash;
      return {
        accessToken: jwt,
        user: user,
      };
    }
    throw new HttpException('wrong email or password', HttpStatus.UNAUTHORIZED);
  }

  async sendOtp(email: string): Promise<boolean> {
    const otp = this.generateOtp();
    const redisKey = `otp:${email}`;
    const TTL_SECONDS = 300; // 5 minute
    // Save OTP to Redis with TTL 300s
    await this.redisService.setWithExpiry(redisKey, otp, TTL_SECONDS);
    // Send Otp use Email via Resend
    const subject = 'Your Verification Code';
    const context = { otp };
    const html = this.emailService.renderTemplate(OTP_EMAIL_TEMPLATE, context);
    return await this.emailService.sendEmail(email, subject, html);
  }

  async register(data: registerUserDto): Promise<SafeUser> {
    const redisKey = `otp:${data.email}`;
    // Get OTP saving in Redis
    const savedOtp = await this.redisService.get(redisKey);
    // if key not found -> OTP has expired or has not been sent
    if (!savedOtp) {
      throw new BadRequestException('The OTP has expired or does not exist!');
    }
    if (savedOtp !== data.otp) {
      throw new BadRequestException('Incorrect OTP!');
    }
    const newUser = await this.usersService.createUser(data, null);
    await this.redisService.del(redisKey);
    return newUser;
  }

  async forgotPassword(email: string): Promise<boolean> {
    const user = await this.usersService.findByEmail(email);
    if (!user) {
      throw new HttpException('email not found!', HttpStatus.NOT_FOUND);
    }
    const token = randomBytes(32).toString('hex');
    const redisKey = `token:${email}`;
    const TTL_SECONDS = 300; // 5 minutes
    await this.redisService.setWithExpiry(redisKey, token, TTL_SECONDS);

    const resetUrl = `${process.env.FRONTEND_URL}/reset-password?token=${token}&email=${email}`;

    const subject = 'Password Reset Request';
    const context = { resetUrl };
    const html = this.emailService.renderTemplate(
      FORGOT_PASSWORD_EMAIL_TEMPLATE,
      context,
    );

    return await this.emailService.sendEmail(email, subject, html);
  }

  async resetPassword(
    email: string,
    newPassword: string,
    token: string,
  ): Promise<boolean> {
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
    const salt = bcrypt.genSaltSync(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);
    user.passwordHash = hashedPassword;
    await this.userRepository.save(user);
    await this.redisService.del(redisKey);
    return true;
  }
}
