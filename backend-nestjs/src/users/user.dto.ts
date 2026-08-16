import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsNotEmpty, IsString } from "class-validator";


class UserSimpleData {
    id!: number;
    email!: string;
    name!: string;
    role!: string;
}

export class UserLoginResponse {
    access_token!: string;
    user!: UserSimpleData;
}
