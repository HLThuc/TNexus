import { Body, Controller, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { LoginDto, LoginResponse, registerUserDto, resetPasswordDto, sendOtpDto, verifyOtpDto } from './auth.dto';
import { AuthService } from './auth.service';

@ApiTags('1. auth')
@Controller('auth')
export class AuthController {
    constructor(
        private authService: AuthService,
    ) {}

    @Post('login')
    async login(@Body() loginDto: LoginDto): Promise<LoginResponse> {
        return await this.authService.login(loginDto.email, loginDto.password);
    }

    @Post('send-otp')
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
