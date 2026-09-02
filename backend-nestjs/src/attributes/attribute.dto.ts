import { ApiProperty } from "@nestjs/swagger";
import { IsEnum, IsNotEmpty, IsNotEmptyObject, IsObject, IsString } from "class-validator";
import { AttributeScopeEnum } from "./attribute.data";
import { Type } from "class-transformer";
import { GetTelemetryDto } from "@/telemetries/telemetry.dto";

export class SaveAttributeDto {
    @IsNotEmpty()
    @IsString()
    @ApiProperty({
        example: "1",
    })
    deviceId!: string;

    @IsNotEmpty()
    @IsEnum(AttributeScopeEnum)
    @ApiProperty({
        example: AttributeScopeEnum.CLIENT,
        description: 'attribute scope',
    })
    scope!: AttributeScopeEnum;

    @IsObject({ message: 'Body must be a JSON object' })
    @IsNotEmptyObject({}, { message: 'JSON body cannot be empty, must have at least 1 key and value' })
    @ApiProperty({
        example: { status: "ok", },
    })
    data!: Record<string, any>;
}

export class GetAttributeDto extends GetTelemetryDto {
    @IsNotEmpty()
    @IsEnum(AttributeScopeEnum)
    @Type(() => String)
    scope!: AttributeScopeEnum;
}

export class DeleteAttributeDto extends GetAttributeDto {}
