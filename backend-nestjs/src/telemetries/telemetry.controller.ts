import { RolesGuard } from "@/auth/guards/roles.guard";
import { Body, Controller, Delete, Get, Post, Query, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import { TelemetryService } from "./telemetry.service";
import { CurrentUser } from "@/auth/decorators/current-user.decorator";
import { CurrentUserDto } from "@/users/user.dto";
import { DeleteTelemetryDto, GetTelemetryDto, saveTelemetryDto } from "./telemetry.dto";
import { TelemetrySimpleData } from "./telemetry.data";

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
        await this.telemetryService.saveData(body.data, body.userId, currentUser.id);
        return { success: true };
    }

    @Get('latest')
    @ApiOperation({
        summary: 'Get latest telemetry data',
        description: 'Retrieves the most recent telemetry data for the authenticated user.',
    })
    @ApiQuery({
        name: 'device_id',
        required: true,
        type: Number,
        description: "Device Id (e.g. 1, 2...).",
    })
    @ApiQuery({
        name: 'key',
        required: false,
        type: String,
        description: "Telemetry Key (e.g. ...).",
    })
    async getlatestData(
        @Query() query: GetTelemetryDto,
    ): Promise<{ success: boolean, data: TelemetrySimpleData[] }> {
        const res = await this.telemetryService.getLatestTelemetryData(query.deviceId, query.key || []);
        return {
            success: true,
            data: res,
        };
    }

    @Delete()
    @ApiQuery({
        name: 'device_id',
        required: true,
        type: Number,
        description: "Device Id (e.g. 1, 2...).",
    })
    @ApiQuery({
        name: 'key',
        required: true,
        type: String,
        description: "Telemetry Key (e.g. ...).",
    })
    async deleteTelemetryData(
        @Query() query: DeleteTelemetryDto,
    ): Promise<{ success: true }> {
        await this.telemetryService.deleteTelemetryData(query.deviceId, query.key);
        return { success: true };
    }
}
