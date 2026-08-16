import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsNotEmpty, IsString } from "class-validator";

export class LoginDto {
    @IsNotEmpty()
    @ApiProperty({
        example: 'admin@example.com',
        description: 'Email đăng nhập',
    })
    @IsEmail()
    email!: string;

    @ApiProperty({
        example: '12345678',
        description: 'Mật khẩu người dùng',
    })
    @IsNotEmpty()
    @IsString()
    password!: string;
}