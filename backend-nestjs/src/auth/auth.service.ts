// src/auth/auth.service.ts
import { BadRequestException, HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserService } from '@/users/user.service';
import * as bcrypt from 'bcrypt';
import { LoginResponse, registerUserDto, SafeUser } from './auth.dto';
import { RedisService } from '@/redis/redis.service';
import { EmailService } from '@/email/email.service';
import { UserRoleEnum } from '@/users/user.data';
import { randomBytes } from 'crypto';
import { InjectRepository } from '@nestjs/typeorm';
import { User } from '@/users/entities/user.entity';
import { Repository } from 'typeorm';

@Injectable()
export class AuthService {
  constructor(
    private usersService: UserService,
    private jwtService: JwtService,
    private redisService: RedisService,
    private emailService: EmailService,
    @InjectRepository(User) private userRepository: Repository<User>,
  ) {}

  private generateOtp(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }
  
  async validateAndGetUser(email: string, pass: string): Promise<any> {
    const user = await this.usersService.findByEmail(email);
    
    if (user && bcrypt.compareSync(pass, user.passwordHash)) {
      const { passwordHash, ...result } = user;
      return result;
    }
    return null;
  }

  async login(email: string, password: string): Promise<LoginResponse> {
    const user = await this.usersService.findByEmail(email);
    if (!user) {
      throw new HttpException(
        "wrong email or password",
        HttpStatus.UNAUTHORIZED
      );
    }
    if (bcrypt.compareSync(password, user.passwordHash)) {
      const payload = {
        email: user.email,
        id: user.id,
        role: user.role,
        status: user.status,
      };
      const jwt = this.jwtService.sign(payload);
      const { passwordHash, ...userData } = user;
      return {
        accessToken: jwt,
        user: { ...userData },
      };
    }
    throw new HttpException(
      "wrong email or password",
      HttpStatus.UNAUTHORIZED
    );
  }

  async sendOtp(email: string): Promise<boolean> {
    const otp = this.generateOtp();
    const redisKey = `otp:${email}`;
    const TTL_SECONDS = 300; // 5 minute
    // Save OTP to Redis with TTL 300s
    await this.redisService.setWithExpiry(redisKey, otp, TTL_SECONDS);
    // Send Otp use Email via Resend
    const subject = 'Your Verification Code';
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; background-color: #f9f9f9; border-radius: 10px;">
        <h2 style="color: #333;">Verify Your Email</h2>
        <p>Hello,</p>
        <p>Your one-time password (OTP) for email verification is:</p>
        <div style="font-size: 24px; font-weight: bold; color: #007BFF; text-align: center; margin: 20px 0;">
          ${otp}
        </div>
        <p>This code is valid for 5 minutes. Please enter it in the verification field to proceed.</p>
        <p>If you did not request this, please ignore this email.</p>
        <hr style="margin: 30px 0; border: none; border-top: 1px solid #ddd;">
        <p style="font-size: 12px; color: #888;">© 2025 Your Company. All rights reserved.</p>
      </div>
    `;
    return await this.emailService.sendEmail(
      email, 
      subject,
      html,
    );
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
      throw new HttpException("email not found!", HttpStatus.NOT_FOUND);
    }
    const token = randomBytes(32).toString('hex');
    const redisKey = `token:${email}`;
    const TTL_SECONDS = 300; // 5 minutes
    await this.redisService.setWithExpiry(redisKey, token, TTL_SECONDS);

    const resetUrl = `${process.env.FRONTEND_URL}/reset-password?token=${token}&email=${email}`;

    const subject = 'Password Reset Request';
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; background-color: #f9f9f9; border-radius: 10px;">
        <h2 style="color: #333;">Password Reset Request</h2>
        <p>Hello,</p>
        <p>You have requested a password reset for your account.</p>
        <p>Please click the button below to reset your password:</p>
        <div style="text-align: center; margin: 20px 0;">
          <a href="${resetUrl}"
             style="background-color: #007BFF; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">
            Reset Password
          </a>
        </div>
        <p>If you did not request this, please ignore this email.</p>
        <p>This link will expire in 5 minutes.</p>
        <hr style="margin: 30px 0; border: none; border-top: 1px solid #ddd;">
        <p style="font-size: 12px; color: #888;">© 2025 Your Company. All rights reserved.</p>
      </div>
    `;

    return await this.emailService.sendEmail(email, subject, html);
  }

  async resetPassword(email: string, newPassword: string, token: string): Promise<boolean> {
    const user = await this.usersService.findByEmail(email);
    if (!user) {
      throw new HttpException("email not found!", HttpStatus.NOT_FOUND);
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
