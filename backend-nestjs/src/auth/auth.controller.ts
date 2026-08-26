import { Body, Controller, Post, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { LoginDto, LoginResponse, registerUserDto, resetPasswordDto, sendOtpDto, verifyOtpDto } from './auth.dto';
import { AuthService } from './auth.service';

@ApiTags('1. auth')
@Controller('auth')
export class AuthController {
    constructor(
        private authService: AuthService,
    ) {}

    @Post('login')
    @ApiOperation({
        summary: 'User Login',
        description: 'Authenticates a user with email and password, returning a login response including access token and user details.'
    })
    async login(@Body() loginDto: LoginDto): Promise<LoginResponse> {
        return await this.authService.login(loginDto.email, loginDto.password);
    }

    @Post('send-otp')
    @ApiOperation({
        summary: 'Send OTP for Email Verification',
        description: 'Sends an OTP to the provided email address for user registration or email verification purposes.'
    })
    async sendOtp(
        @Body() body: sendOtpDto
    ): Promise<{ success: boolean, message: string}> {
        const success = await this.authService.sendOtp(body.email);
        return {
            success: success,
            message: success
                ? 'The OTP has been sent to your email!'
                : 'Failed to send OTP. Please try again.'
        };
    }

    @Post('register')
    @ApiOperation({
        summary: 'Register New User',
        description: 'Registers a new user with the provided details and returns the created user data.'
    })
    async register(
        @Body() body: registerUserDto
    ) {
        const newUser = await this.authService.register(body);
        return {
            success: true,
            data: newUser,
        }
    }

    @Post('forgot-password')
    @ApiOperation({
        summary: 'Request Password Reset',
        description: 'Sends a password reset OTP to the user\'s email address for initiating the password recovery process.'
    })
    async forgotPassword(
        @Body() body: sendOtpDto,
    ): Promise<{ success: boolean, message: string }> {
        const success = await this.authService.forgotPassword(body.email);
        return {
            success: success,
            message: success ? 'Password reset OTP sent successfully!' : 'Failed to send password reset OTP.',
        }
    }

    @Post('reset-password')
    @ApiOperation({
        summary: 'Reset User Password',
        description: 'Resets the user\'s password using the provided email, new password, and token from the reset request.'
    })
    async resetPassword(
        @Body() body: resetPasswordDto,
    ): Promise<{ success: boolean, message: string }> {
        const success = await this.authService.resetPassword(body.email, body.new_password, body.token);
        return {
            success: success,
            message: success
                ? 'Password has been reset successfully!'
                : 'Failed to reset password. Please check the token or email.'
        }
    }
}
