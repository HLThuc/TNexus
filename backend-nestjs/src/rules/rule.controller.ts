import { CurrentUser } from "@/auth/decorators/current-user.decorator";
import { RolesGuard } from "@/auth/guards/roles.guard";
import { CurrentUserDto } from "@/users/user.dto";
import { Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { ApiBearerAuth, ApiTags, ApiResponse, ApiBody, ApiQuery } from "@nestjs/swagger";
import { CreateRuleDto, UpdateRuleDto } from "./rule.dto";
import { CreateRuleExamples, UpdateRuleExamples } from "./rule.example";
import { RuleService } from "./rule.service";
import { Rule } from "./entities/rule.entity";


@ApiTags('6. rules')
@Controller('rules')
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class RuleController {
    constructor(
        private ruleService: RuleService,
    ) {}

    @Post()
    @ApiBody({
      description: 'Create a new rule with conditions and actions',
      examples: CreateRuleExamples
    })
    async createNewRule(
        @CurrentUser() currentUserdto: CurrentUserDto,
        @Body() body: CreateRuleDto,
    ): Promise<{ success: boolean, data: Rule }> {
        const newRule = await this.ruleService.createNewRule(body, currentUserdto);
        return {
            success: true,
            data: newRule,
        };
    }

    @Get()
    @ApiQuery({
        name: 'userId',
        required: false,
        type: String,
        description: "User Id (e.g. 1, 2...).",
    })
    async getRules(
        @CurrentUser() currentUserdto: CurrentUserDto,
        @Query('userId') userId?: string,
    ): Promise<{ success: boolean, data: Rule[] }> {
        const rules = await this.ruleService.getRulesByUserId(userId, currentUserdto);
        return {
            success: true,
            data: rules,
        };
    }

    @Get(':id')
    async getRuleByDeviceId(
        @CurrentUser() currentUserdto: CurrentUserDto,
        @Param('id') id: string,
    ): Promise<{ success: boolean, data: Rule }> {
        const rules = await this.ruleService.getRuleById(id, currentUserdto);
        return {
            success: true,
            data: rules,
        };
    }
    
    @Put(':id')
    @ApiBody({
      description: 'Update a existing rule with conditions and actions',
      examples: UpdateRuleExamples,
    })
    async updateRule(
        @CurrentUser() currentUserdto: CurrentUserDto,
        @Body() body: UpdateRuleDto,
        @Param('id') id: string,
    ): Promise<{ success: boolean, data: Rule }> {
        const updatedRule = await this.ruleService.updateRule(id, body, currentUserdto);
        return {
            success: true,
            data: updatedRule,
        };
    }

    @Delete(':id')
    async deleteRule(
        @CurrentUser() currentUserdto: CurrentUserDto,
        @Param('id') id: string,
    ): Promise<{ success: boolean }> {
        await this.ruleService.deleteRule(id, currentUserdto);
        return { success: true };
    }
}
