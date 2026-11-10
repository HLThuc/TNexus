import { UserRoleEnum } from '@/users/constants/user.data';
import { User } from '@/users/entities/user.entity';
import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @IsNotEmpty()
  @ApiProperty({
    example: 'admin@example.com',
    description: 'Login Email',
  })
  @IsEmail()
  email!: string;

  @IsNotEmpty()
  @ApiProperty({
    example: 'admin1234',
    description: 'new password',
  })
  @IsString()
  password!: string;
}

export class RefreshDto {
  @IsNotEmpty()
  @IsString()
  @ApiProperty({
    example: 'abcxyz',
    description: 'refresh token',
  })
  refreshToken!: string;
}

export class LogoutDto {
  @IsNotEmpty()
  @IsString()
  @ApiProperty({
    example: 'abcxyz',
    description: 'refresh token',
  })
  accessToken!: string;
}

export type SafeUser = Pick<User, 'id' | 'email' | 'name' | 'role' | 'status' | 'parentId'>;

export class LoginResponse {
  accessToken!: string;
  refreshToken!: string;
  user!: SafeUser;
}

export class sendOtpDto {
  @IsNotEmpty()
  @IsEmail()
  @MinLength(6)
  @MaxLength(254)
  @ApiProperty({
    example: 'admin@example.com',
    description: 'Register Email',
  })
  email!: string;
}

export class verifyOtpDto extends sendOtpDto {
  @IsNotEmpty()
  @IsString()
  @ApiProperty({
    example: 'xxxxxxx',
    description: 'Otp',
  })
  otp!: string;
}

export class registerUserDto {
  @IsNotEmpty()
  @IsEmail()
  @MinLength(6)
  @MaxLength(254)
  @ApiProperty({
    example: 'abc@example.com',
    description: 'Register Email',
  })
  email!: string;

  @IsString()
  @ApiProperty({
    example: 'admin1',
    description: 'user name',
  })
  name!: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(8, { message: 'The new password must be at least 8 characters long' })
  @MaxLength(64, { message: 'Password is too long. Please enter at most 64 characters.' })
  @ApiProperty({
    example: '123456Aa@',
    description: 'strong user password',
  })
  password!: string;

  @IsNotEmpty()
  @IsString()
  @ApiProperty({
    example: 'xxxxxxx',
    description: 'Otp',
  })
  otp!: string;

  @IsOptional()
  @IsNotEmpty()
  @IsIn([UserRoleEnum.USER], {
    message: `The role must be user only`,
  })
  role?: UserRoleEnum;
}

export class resetPasswordDto {
  @IsNotEmpty()
  @ApiProperty({
    example: 'admin@example.com',
    description: 'email of account to reset password',
  })
  @IsEmail()
  email!: string;

  @IsNotEmpty()
  @ApiProperty({
    example: '12345678',
    description: 'new password',
  })
  @MinLength(8, { message: 'The new password must be at least 8 characters long' })
  @MaxLength(64, { message: 'Password is too long. Please enter at most 64 characters.' })
  @IsString()
  newPassword!: string;

  @IsNotEmpty()
  @ApiProperty({
    example: 'abcdefgh123456',
    description: 'reset password token',
  })
  @IsString()
  token!: string;
}
