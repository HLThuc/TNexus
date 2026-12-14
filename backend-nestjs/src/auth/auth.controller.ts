import { RateLimitKey } from '@/rate-limit/constants/rate-limit-key';
import { IpRateLimit } from '@/rate-limit/constants/rate-limit.data';
import { IpRateLimitGuard } from '@/rate-limit/guards/ip-rate-limit.guard';
import { ApiV1Prefix } from '@/shared/configs/api-prefix.config';
import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { LoginResponse } from './constants/auth.data';
import { LoginDto, LogoutDto, RefreshDto, RegisterUserDto, resetPasswordDto, sendOtpDto } from './dto/auth.dto';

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
  @IpRateLimit(RateLimitKey.AuthLogin)
  @ApiResponse({
    status: 201,
    description: 'Login successful',
    content: {
      'application/json': {
        examples: {
          loginExample: {
            value: {
              accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXV...',
              refreshToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXV...',
              user: {
                id: '1',
                email: 'admin@example.com',
                name: 'Super Admin',
                parentId: null,
                role: 'SUPER_ADMIN',
                status: 'ACTIVE',
                createdAt: '2026-11-02T14:26:11.843Z',
              },
            },
          },
        },
      },
    },
  })
  async login(@Body() loginDto: LoginDto): Promise<LoginResponse> {
    return await this.authService.login(loginDto.email, loginDto.password);
  }

  @Post('refresh')
  @IpRateLimit(RateLimitKey.AuthRefresh)
  @ApiOperation({
    summary: 'Refresh Access Token',
    description:
      'Generates a new access token using a valid refresh token. This endpoint is used to extend the user session without requiring re-authentication.',
  })
  @ApiResponse({
    status: 201,
    description: 'Token refreshed successfully',
    content: {
      'application/json': {
        examples: {
          refreshExample: {
            value: {
              accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpX...',
              refreshToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXV...',
            },
          },
        },
      },
    },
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
  @IpRateLimit(RateLimitKey.AuthLogout)
  @ApiResponse({
    status: 201,
    description: 'Logout successful',
    content: {
      'application/json': {
        examples: {
          logoutExample: {
            value: {
              success: true,
            },
          },
        },
      },
    },
  })
  async logout(@Body() logoutDto: LogoutDto): Promise<{ success: boolean }> {
    await this.authService.logout(logoutDto.refreshToken);
    return { success: true };
  }

  @Post('send-otp')
  @IpRateLimit(RateLimitKey.AuthSendOtp)
  @ApiOperation({
    summary: 'Send OTP for Email Verification',
    description: 'Sends an OTP to the provided email address for user registration or email verification purposes.',
  })
  @ApiResponse({
    status: 201,
    description: 'OTP sent successfully',
    content: {
      'application/json': {
        examples: {
          sendOtpSuccessExample: {
            value: {
              success: true,
              message: 'The OTP is being processed and will be sent soon.',
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 429,
    description: 'Too many requests',
    content: {
      'application/json': {
        examples: {
          sendOtpFailExample: {
            value: {
              statusCode: 429,
              message: 'You have requested an OTP too recently. Please try again later.',
              data: {
                remainTime: 56.740999937057495,
              },
            },
          },
        },
      },
    },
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
  @IpRateLimit(RateLimitKey.AuthRegisterUser)
  @ApiResponse({
    status: 201,
    description: 'User registered successfully',
    content: {
      'application/json': {
        examples: {
          registerExample: {
            value: {
              success: true,
              data: {
                id: '4',
                parentId: null,
                email: 'abc@xyz.com',
                name: 'user1',
                role: 'USER',
                status: 'ACTIVE',
                createdAt: '2026-11-02T14:26:11.843Z',
              },
            },
          },
        },
      },
    },
  })
  async register(@Body() body: RegisterUserDto) {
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
  @IpRateLimit(RateLimitKey.AuthForgotPassword)
  @ApiResponse({
    status: 201,
    description: 'Password reset OTP sent successfully',
    content: {
      'application/json': {
        examples: {
          forgotPasswordExample: {
            value: {
              success: true,
              message: 'The OTP is being processed and will be sent soon.',
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 429,
    description: 'Too many requests',
    content: {
      'application/json': {
        examples: {
          forgotPasswordFailExample: {
            value: {
              statusCode: 429,
              message: 'Too many requests. Please try again in a minute.',
              data: {
                remainTime: 27.282999992370605,
              },
            },
          },
        },
      },
    },
  })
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
  @IpRateLimit(RateLimitKey.AuthResetPassword)
  @ApiResponse({
    status: 201,
    description: 'Password reset successfully',
    content: {
      'application/json': {
        examples: {
          resetPasswordExample: {
            value: {
              success: true,
              message: 'Password has been reset successfully!',
            },
          },
        },
      },
    },
  })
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
