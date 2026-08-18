import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsIn, IsNotEmpty, IsString, IsStrongPassword } from "class-validator";
import { User } from "@/users/entities/user.entity";
import { CreateUserDto } from "@/users/user.dto";
import { UserRoleEnum } from "@/users/user.data";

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
        example: '12345678',
        description: 'new password',
    })
    @IsStrongPassword(
        { minLength: 8, minUppercase: 1, minNumbers: 1, minSymbols: 1 },
        { message: 'The new password must be at least 8 characters long and include uppercase letters, numbers, and special characters.' }
      )
    @IsString()
    password!: string;
}

export type SafeUser = Omit<User, 'passwordHash'>;

export class LoginResponse {
    access_token!: string;
    user!: SafeUser;
}

export class sendOtpDto {
    @IsNotEmpty()
    @IsEmail()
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
        description: 'Otp'
    })
    otp!: string;
}

export class registerUserDto extends CreateUserDto {
    @IsNotEmpty()
    @IsString()
    @ApiProperty({
        example: 'xxxxxxx',
        description: 'Otp'
    })
    otp!: string;

    @IsNotEmpty()
    @IsIn([UserRoleEnum.USER], {
        message: `The role must be user only`
    })
    @ApiProperty({
        example: "user",
        description: "role of registering user"
    })
    declare role: UserRoleEnum;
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
    @IsStrongPassword(
        { minLength: 8, minUppercase: 1, minNumbers: 1, minSymbols: 1 },
        { message: 'The new password must be at least 8 characters long and include uppercase letters, numbers, and special characters.' }
      )
    @IsString()
    new_password!: string;

    @IsNotEmpty()
    @ApiProperty({
        example: 'abcdefgh123456',
        description: 'reset password token',
    })
    @IsString()
    token!: string;
}
