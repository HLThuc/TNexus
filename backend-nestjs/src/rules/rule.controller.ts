import { RolesGuard } from "@/auth/guards/roles.guard";
import { Controller, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";


@ApiTags('6. rules')
@Controller('rules')
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class RuleController {
    constructor() {}
}
