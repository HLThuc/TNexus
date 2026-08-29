import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsEnum, IsNotEmpty, IsNumber, IsString, IsStrongPassword } from "class-validator";
import { UserRoleEnum } from "./user.data";

export class CreateUserDto {
    @IsNotEmpty()
    @IsEmail()
    @ApiProperty({
        example: "abc@example.com",
        description: "Register Email"
    })
    email!: string;

    @IsString()
    @ApiProperty({
        example: "admin1",
        description: "user name"
    })
    name!: string;

    @IsNotEmpty()
    @IsString()
    @IsStrongPassword()
    @ApiProperty({
        example: "123456Aa@",
        description: "strong user password"
    })
    password!: string;

    @IsNotEmpty()
    @IsEnum(UserRoleEnum, {
        message: `The role must be one of the following values: ${Object.values(UserRoleEnum).join(', ')}`
    })
    @ApiProperty({
        example: "user",
        description: "role of registering user"
    })
    role!: UserRoleEnum;
}

export class CurrentUserDto {
    @IsNotEmpty()
    @IsEmail()
    email!: string;

    @IsNotEmpty()
    @IsNumber()
    id!: string;

    @IsNotEmpty()
    @IsString()
    @IsEnum(UserRoleEnum, {
        message: `The role must be one of the following values: ${Object.values(UserRoleEnum).join(', ')}`
    })
    role!: UserRoleEnum;
}

export class RenameDto {
    @IsString()
    @IsNotEmpty()
    @ApiProperty({
        example: "newName",
    })
    name!: string;
}

export class ChangePasswordDto {
  @ApiProperty({ example: 'OldPass@123' })
  @IsNotEmpty()
  @IsString()
  oldPassword!: string;

  @ApiProperty({ example: 'NewPass@456' })
  @IsNotEmpty()
  @IsStrongPassword(
    { minLength: 8, minUppercase: 1, minNumbers: 1, minSymbols: 1 },
    { message: 'The new password must be at least 8 characters long and include uppercase letters, numbers, and special characters.' }
  )
  newPassword!: string;
}
