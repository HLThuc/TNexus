import { RolesGuard } from "@/auth/guards/roles.guard";
import { Body, Controller, Get, Post, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { TelemetryService } from "./telemetry.service";
import { CurrentUser } from "@/auth/decorators/current-user.decorator";
import { CurrentUserDto } from "@/users/user.dto";
import { saveTelemetryDto } from "./telemetry.dto";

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
        await this.telemetryService.saveData(body.data, body.device_id, currentUser.id);
        return { success: true };
    }

    @Get('latest')
    @ApiOperation({
        summary: 'Get latest telemetry data',
        description: 'Retrieves the most recent telemetry data for the authenticated user.',
    })
    async getlatestData(
        @CurrentUser() currentUser: CurrentUserDto,
    ) {
        return await this.telemetryService.getLatestTelemetryData(currentUser.id);
    }
}
