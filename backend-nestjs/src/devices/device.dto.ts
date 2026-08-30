import { IsNotEmpty, IsNumber, IsOptional, IsString } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class CreateDeviceDto {
    @IsString()
    @IsNotEmpty()
    @ApiProperty({
        example: 'Device1',
    })
    name!: string;

    @IsString()
    @IsOptional()
    @ApiProperty({
        example: 1,
    })
    userId!: string;
}

export class UpdateDeviceDto extends CreateDeviceDto {
    @IsString()
    @ApiProperty({
        example: "1",
    })
    id!: string;
}
