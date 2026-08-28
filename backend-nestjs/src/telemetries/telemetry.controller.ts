import { RolesGuard } from "@/auth/guards/roles.guard";
import { Body, Controller, Get, Post, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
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
    async saveData(
        @CurrentUser() currentUser: CurrentUserDto,
        @Body() body: saveTelemetryDto,
    ): Promise<{ success: boolean }> {
        await this.telemetryService.saveData(body.data, body.device_id, currentUser.id);
        return { success: true };
    }

    @Get()
    async getData(
        @CurrentUser() currentUser: CurrentUserDto,
    ) {
        return await this.telemetryService.getLatestMetricData(currentUser.id);
    }
}
