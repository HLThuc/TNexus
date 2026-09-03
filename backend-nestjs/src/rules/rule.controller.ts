import { CurrentUser } from "@/auth/decorators/current-user.decorator";
import { RolesGuard } from "@/auth/guards/roles.guard";
import { CurrentUserDto } from "@/users/user.dto";
import { Body, Controller, Post, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { ApiBearerAuth, ApiTags, ApiResponse, ApiBody } from "@nestjs/swagger";
import { CreateRuleDto } from "./rule.dto";
import { CreateRuleExamples } from "./rule.example";


@ApiTags('6. rules')
@Controller('rules')
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class RuleController {
    constructor() {}

    @Post()
    @ApiBody({
      description: 'Create a new rule with conditions and actions',
      examples: CreateRuleExamples
    })
    async createNewRule(
        @CurrentUser() currentUserdto: CurrentUserDto,
        @Body() createRuleDto: CreateRuleDto,
    ) {
        
    }
}
