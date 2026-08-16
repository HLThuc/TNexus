import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsNotEmpty, IsNumber, IsString } from "class-validator";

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

    @IsString()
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
