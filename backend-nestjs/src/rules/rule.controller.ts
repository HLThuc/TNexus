import { CurrentUser } from '@/auth/decorators/current-user.decorator';
import { UserRateLimit } from '@/rate-limit/constants/rate-limit.data';
import { UserRateLimitGuard } from '@/rate-limit/guards/user-rate-limit.guard';
import { ApiV1Prefix } from '@/shared/configs/api-prefix.config';
import { NotEmptyPipe } from '@/shared/pipes/not-empty.pipe';
import { CurrentUserDto } from '@/users/dto/user.dto';
import { Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CreateRuleExamples, UpdateRuleExamples } from './constants/rule.example';
import { CreateRuleDto, GetRulesByUserIdQuery, UpdateRuleDto } from './dto/rule.dto';
import { Rule } from './entities/rule.entity';
import { RuleService } from './rule.service';

@ApiTags('6. rules')
@Controller(`${ApiV1Prefix}/rules`)
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), UserRateLimitGuard)
export class RuleController {
  constructor(private readonly ruleService: RuleService) {}

  @Post()
  @UserRateLimit(5, 60)
  @ApiBody({
    description: 'Create a new rule with conditions and actions',
    examples: CreateRuleExamples,
  })
  @ApiOperation({
    summary: 'Create a new rule',
    description:
      'Creates a new rule based on the provided data, including conditions and actions. \
      The user making the request will be associated as the owner of this rule.',
  })
  async createNewRule(
    @CurrentUser() currentUserdto: CurrentUserDto,
    @Body() body: CreateRuleDto,
  ): Promise<{ success: boolean; data: Rule }> {
    const newRule = await this.ruleService.createNewRule(body, currentUserdto);
    return {
      success: true,
      data: newRule,
    };
  }

  @Get()
  @UserRateLimit(20, 60)
  @ApiQuery({
    name: 'userId',
    required: false,
    type: String,
    description: 'User Id (e.g. 1, 2...).',
  })
  @ApiOperation({
    summary: 'Get rules with optional filtering by user ID',
    description:
      'Retrieves a list of rules, optionally filtered by user ID. ' +
      'Supports pagination via page and limit query parameters.',
  })
  async getRules(
    @CurrentUser() currentUserdto: CurrentUserDto,
    @Query() query: GetRulesByUserIdQuery,
  ): Promise<{ success: boolean; data: Rule[] }> {
    const { userId } = query;
    const data = await this.ruleService.getRulesByUserId(userId, currentUserdto);
    return {
      success: true,
      data,
    };
  }

  @Get(':id')
  @UserRateLimit(20, 60)
  @ApiOperation({
    summary: 'Get a rule by ID',
    description:
      'Retrieves the details of a specific rule identified by its unique ID. \
      Access is restricted to authorized users only.',
  })
  async getRuleByDeviceId(
    @CurrentUser() currentUserdto: CurrentUserDto,
    @Param('id', NotEmptyPipe) id: string,
  ): Promise<{ success: boolean; data: Rule }> {
    const rules = await this.ruleService.getRuleById(id, currentUserdto);
    return {
      success: true,
      data: rules,
    };
  }

  @Put(':id')
  @UserRateLimit(15, 60)
  @ApiBody({
    description: 'Update a existing rule with conditions and actions',
    examples: UpdateRuleExamples,
  })
  @ApiOperation({
    summary: 'Update an existing rule',
    description:
      'Updates the details of an existing rule identified by its ID. ' +
      'The request body should contain updated information for the rule.',
  })
  async updateRule(
    @CurrentUser() currentUserdto: CurrentUserDto,
    @Body() body: UpdateRuleDto,
    @Param('id', NotEmptyPipe) id: string,
  ): Promise<{ success: boolean; data: Rule }> {
    const updatedRule = await this.ruleService.updateRule(id, body, currentUserdto);
    return {
      success: true,
      data: updatedRule,
    };
  }

  @Delete(':id')
  @UserRateLimit(5, 60)
  @ApiOperation({
    summary: 'Delete a rule',
    description: 'Deletes the rule identified by its unique ID. Only authorized users can perform this action.',
  })
  async deleteRule(
    @CurrentUser() currentUserdto: CurrentUserDto,
    @Param('id', NotEmptyPipe) id: string,
  ): Promise<{ success: boolean }> {
    await this.ruleService.deleteRule(id, currentUserdto);
    return { success: true };
  }
}
