import { RolesGuard } from "@/auth/guards/roles.guard";
import { Body, Controller, Delete, Get, Post, Query, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import { TelemetryService } from "./telemetry.service";
import { CurrentUser } from "@/auth/decorators/current-user.decorator";
import { CurrentUserDto } from "@/users/user.dto";
import { DeleteTelemetryDto, GetTelemetryDto, GetTelemetryHistoryDto, saveTelemetryDto, TelemetryHistoryData, TelemetryHistorySingleData } from "./telemetry.dto";
import { OrderByEnum } from "@/shared/data/common.enum";

@ApiTags('4. telemetries')
@Controller('telemetries')
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class TelemetryController {
    constructor(
        private telemetryService: TelemetryService,
    ) {}

    @Post()
    @ApiOperation({
        summary: 'Insert new telemetry data',
        description: 'Saves new telemetry data for a specific device associated with the authenticated user.',
    })
    async saveData(
        @CurrentUser() currentUser: CurrentUserDto,
        @Body() body: saveTelemetryDto,
    ): Promise<{ success: boolean }> {
        await this.telemetryService.saveData(body, currentUser);
        return { success: true };
    }

    @Get('history')
    @ApiOperation({
        summary: 'Get latest telemetry data',
        description: 'Retrieves the most recent telemetry data for the authenticated user.',
    })
    @ApiQuery({
        name: 'deviceId',
        required: true,
        type: String,
        description: "Device Id (e.g. 1, 2...).",
    })
    @ApiQuery({
        name: 'key',
        required: false,
        type: [String],
        description: "Telemetry Key(s) (e.g., 'temperature', or multiple values like 'temp,humidity'). Supports comma-separated keys in a single query parameter.",
        example: ['temperature', 'humidity'],
    })
    @ApiQuery({
        name: 'startTs',
        required: true,
        type: Number,
        description: "start timestamp (e.g. 1788245077000).",
    })
    @ApiQuery({
        name: 'endTs',
        required: true,
        type: Number,
        description: "end timestamp (e.g. 1788245090000).",
    })
    @ApiQuery({
        name: 'limit',
        required: false,
        type: Number,
        description: "data limit (e.g. 500).",
    })
    @ApiQuery({
        name: 'orderBy',
        required: false,
        type: String,
        enum: OrderByEnum,
        description: "order (e.g. ASC, DEC).",
    })
    async getData(
        @CurrentUser() currentUser: CurrentUserDto,
        @Query() query: GetTelemetryHistoryDto,
    ): Promise<{ success: boolean, data: Record<string, TelemetryHistorySingleData[]> }> {
        const res = await this.telemetryService.getTelemetryHistory(
            currentUser,
            query,
        );
        return {
            success: true,
            data: res,
        };
    }

    @Get('latest')
    @ApiOperation({
        summary: 'Get latest telemetry data',
        description: 'Retrieves the most recent telemetry data for the authenticated user.',
    })
    @ApiQuery({
        name: 'deviceId',
        required: true,
        type: String,
        description: "Device Id (e.g. 1, 2...).",
    })
    @ApiQuery({
        name: 'key',
        required: false,
        type: [String],
        description: "Telemetry Key(s) (e.g., 'temperature', or multiple values like 'temp,humidity'). Supports comma-separated keys in a single query parameter.",
        example: ['temperature', 'humidity'],
    })
    async getlatestData(
        @CurrentUser() currentUser: CurrentUserDto,
        @Query() query: GetTelemetryDto,
    ): Promise<{ success: boolean, data: TelemetryHistoryData }> {
        const res = await this.telemetryService.getLatestTelemetryData(currentUser, query.deviceId, query.key || []);
        return {
            success: true,
            data: res,
        };
    }

    @Delete()
    @ApiOperation({
        summary: 'Delete telemetry data',
        description: 'Deletes telemetry data for a specific device and key associated with the authenticated user.',
    })
    @ApiQuery({
        name: 'deviceId',
        required: true,
        type: String,
        description: "Device Id (e.g. 1, 2...).",
    })
    @ApiQuery({
        name: 'key',
        required: true,
        type: [String],
        description: "Telemetry Key(s) to delete (e.g., 'temperature', or multiple values like 'temp,humidity'). Supports comma-separated keys in a single query parameter.",
        example: ['temperature'],
    })
    async deleteTelemetryData(
        @CurrentUser() currentUser: CurrentUserDto,
        @Query() query: DeleteTelemetryDto,
    ): Promise<{ success: true }> {
        await this.telemetryService.deleteTelemetryData(currentUser, query.deviceId, query.key);
        return { success: true };
    }
}
