import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsNotEmpty, IsString } from "class-validator";

export class LoginDto {
    @IsNotEmpty()
    @ApiProperty({
        example: 'admin@example.com',
        description: 'Login Email',
    })
    @IsEmail()
    email!: string;

    @ApiProperty({
        example: '12345678',
        description: 'user password',
    })
    @IsNotEmpty()
    @IsString()
    password!: string;
}