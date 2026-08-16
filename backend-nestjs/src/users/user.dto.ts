import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsEnum, IsNotEmpty, IsNumber, IsString } from "class-validator";
import { UserRoles } from "./user.data";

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
    @ApiProperty({
        example: "123456",
        description: "user password"
    })
    password!: string;

    @IsEnum(UserRoles, {
        message: `The role must be one of the following values: ${Object.values(UserRoles).join(', ')}`
    })
    @ApiProperty({
        example: "user",
        description: "role of registering user"
    })
    role!: string;
}

export class CurrentUserDto {
    @IsNotEmpty()
    @IsEmail()
    email!: string;

    @IsNotEmpty()
    @IsNumber()
    sub!: string;

    @IsNotEmpty()
    @IsString()
    role!: string;
}

export class RenameDto {
    @IsString()
    @IsNotEmpty()
    @ApiProperty({
        example: "newName",
    })
    name!: string;
}
