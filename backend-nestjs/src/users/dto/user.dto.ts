import { PaginationQueryDto } from '@/shared/dto/pagination.dto';
import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsStrongPassword,
  MaxLength,
  MinLength,
} from 'class-validator';
import { UserRoleEnum, UserStatusEnum } from '../constants/user.data';

export class CreateUserDto {
  @IsNotEmpty()
  @IsEmail()
  @MaxLength(255)
  @ApiProperty({
    example: 'abc@example.com',
    description: 'Register Email',
  })
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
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
  @IsEnum(UserRoleEnum, {
    message: `The role must be one of the following values: ${Object.values(UserRoleEnum).join(', ')}`,
  })
  @ApiProperty({
    example: UserRoleEnum.USER,
    description: 'role of registering user',
  })
  role!: UserRoleEnum;
}

export class CurrentUserDto {
  @IsNotEmpty()
  @IsEmail()
  email!: string;

  @IsNotEmpty()
  @IsString()
  id!: string;

  @IsNotEmpty()
  @IsEnum(UserRoleEnum, {
    message: `The role must be one of the following values: ${Object.values(UserRoleEnum).join(', ')}`,
  })
  role!: UserRoleEnum;

  @IsNotEmpty()
  @IsEnum(UserStatusEnum, {
    message: `The status must be one of the following values: ${Object.values(UserStatusEnum).join(', ')}`,
  })
  status!: UserStatusEnum;
}

export class RenameDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  @ApiProperty({
    example: 'newName',
  })
  name!: string;
}

export class ChangePasswordDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(150)
  @ApiProperty({ example: 'OldPass@123' })
  oldPassword!: string;

  @IsNotEmpty()
  @IsStrongPassword(
    { minLength: 8, minUppercase: 1, minNumbers: 1, minSymbols: 1 },
    {
      message:
        'The new password must be at least 8 characters long and include uppercase letters, numbers, and special characters.',
    },
  )
  @MaxLength(150)
  @ApiProperty({ example: 'NewPass@456' })
  newPassword!: string;
}

export class GetUserDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(150)
  keyword?: string;

  @IsOptional()
  @IsEnum(UserRoleEnum)
  role?: UserRoleEnum;
}
