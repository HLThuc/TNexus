import { IpRateLimit } from '@/rate-limit/constants/rate-limit.data';
import { IpRateLimitGuard } from '@/rate-limit/guards/ip-rate-limit.guard';
import { ApiV1Prefix } from '@/shared/configs/api-prefix.config';
import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import {
  LoginDto,
  LoginResponse,
  LogoutDto,
  RefreshDto,
  registerUserDto,
  resetPasswordDto,
  sendOtpDto,
} from './dto/auth.dto';

@ApiTags('1. auth')
@Controller(`${ApiV1Prefix}/auth`)
@UseGuards(IpRateLimitGuard)
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @ApiOperation({
    summary: 'User Login',
    description:
      'Authenticates a user with email and password, returning a login response including access token and user details.',
  })
  @IpRateLimit(10, 60)
  async login(@Body() loginDto: LoginDto): Promise<LoginResponse> {
    return await this.authService.login(loginDto.email, loginDto.password);
  }

  @Post('refresh')
  @IpRateLimit(5, 60)
  @ApiOperation({
    summary: 'Refresh Access Token',
    description:
      'Generates a new access token using a valid refresh token. This endpoint is used to extend the user session without requiring re-authentication.',
  })
  async refresh(@Body() refreshDto: RefreshDto): Promise<{ accessToken: string; refreshToken: string }> {
    return await this.authService.refresh(refreshDto.refreshToken);
  }

  @Post('logout')
  @ApiOperation({
    summary: 'User Logout',
    description:
      'Invalidates the provided access token, effectively logging out the user. The refresh token is also invalidated to prevent further token refreshes.',
  })
  @IpRateLimit(10, 60)
  async logout(@Body() logoutDto: LogoutDto): Promise<{ success: boolean }> {
    await this.authService.logout(logoutDto.accessToken);
    return { success: true };
  }

  @Post('send-otp')
  @IpRateLimit(20, 30)
  @ApiOperation({
    summary: 'Send OTP for Email Verification',
    description: 'Sends an OTP to the provided email address for user registration or email verification purposes.',
  })
  async sendOtp(@Body() body: sendOtpDto): Promise<{ success: boolean; message: string }> {
    await this.authService.sendOtp(body.email);
    return {
      success: true,
      message: 'The OTP is being processed and will be sent soon.',
    };
  }

  @Post('register')
  @ApiOperation({
    summary: 'Register New User',
    description: 'Registers a new user with the provided details and returns the created user data.',
  })
  @IpRateLimit(10, 60)
  async register(@Body() body: registerUserDto) {
    const newUser = await this.authService.register(body);
    return {
      success: true,
      data: newUser,
    };
  }

  @Post('forgot-password')
  @ApiOperation({
    summary: 'Request Password Reset',
    description: "Sends a password reset OTP to the user's email address for initiating the password recovery process.",
  })
  @IpRateLimit(20, 30)
  async forgotPassword(@Body() body: sendOtpDto): Promise<{ success: boolean; message: string }> {
    await this.authService.forgotPassword(body.email);
    return {
      success: true,
      message: 'The OTP is being processed and will be sent soon.',
    };
  }

  @Post('reset-password')
  @ApiOperation({
    summary: 'Reset User Password',
    description: "Resets the user's password using the provided email, new password, and token from the reset request.",
  })
  @IpRateLimit(10, 60)
  async resetPassword(@Body() body: resetPasswordDto): Promise<{ success: boolean; message: string }> {
    const success = await this.authService.resetPassword(body.email, body.newPassword, body.token);
    return {
      success: success,
      message: success
        ? 'Password has been reset successfully!'
        : 'Failed to reset password. Please check the token or email.',
    };
  }
}
