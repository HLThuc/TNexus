import { IsNotEmpty, IsNumber, IsOptional, IsString } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class CreateDeviceDto {
    @IsString()
    @IsNotEmpty()
    @ApiProperty({
        example: 'Device1',
    })
    name!: string;

    @IsNumber()
    @IsOptional()
    @ApiProperty({
        example: 1,
    })
    user_id!: number;
}

export class UpdateDeviceDto extends CreateDeviceDto {
    @IsNumber()
    @ApiProperty({
        example: 1,
    })
    id!: number;
}
