import { RolesGuard } from "@/auth/guards/roles.guard";
import { Controller, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { TelemetryService } from "./telemetry.service";

@ApiTags('4. telemetries')
@Controller('telemetries')
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class TelemetryController {
    constructor(
        private telemetryService: TelemetryService,
    ) {}
}
