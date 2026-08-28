import { ApiProperty } from "@nestjs/swagger";
import { IsNotEmpty, IsNotEmptyObject, IsNumber, IsObject } from "class-validator";

export class saveTelemetryDto {
    @IsNumber()
    @IsNotEmpty()
    @ApiProperty({
        example: 1
    })
    device_id!: number

    @IsObject({ message: 'Body must be a JSON object' })
    @IsNotEmptyObject({}, { message: 'JSON body cannot be empty, must have at least 1 key and value' })
    @ApiProperty({
        example: { temperature: 27, },
        description: 'saving data'
    })
    data!: Record<string | number, any>;
}
