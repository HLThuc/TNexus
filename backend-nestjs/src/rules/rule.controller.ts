import { CurrentUser } from '@/auth/decorators/current-user.decorator';
import { RateLimitKey } from '@/rate-limit/constants/rate-limit-key';
import { UserRateLimit } from '@/rate-limit/constants/rate-limit.data';
import { UserRateLimitGuard } from '@/rate-limit/guards/user-rate-limit.guard';
import { ApiV1Prefix } from '@/shared/configs/api-prefix.config';
import { bigIntIdDto } from '@/shared/dto/common.dto';
import { CurrentUserDto } from '@/users/dto/user.dto';
import { Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ExceptionMessages } from '@/shared/data/common.constant';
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
  @UserRateLimit(RateLimitKey.RuleCreate)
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
  @ApiResponse({
    status: 401,
    description: `Unauthorized; ${ExceptionMessages.USER_HAS_BEEN_DELETED}`,
    content: {
      'application/json': {
        examples: {
          unauthorized: {
            value: { statusCode: 401, message: 'Unauthorized' },
          },
          userDeleted: {
            value: { statusCode: 401, message: ExceptionMessages.USER_HAS_BEEN_DELETED },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: `${ExceptionMessages.EXECUTION_ORDER_INVALID}; ${ExceptionMessages.MAX_RULE_PER_USER}`,
    content: {
      'application/json': {
        examples: {
          executionOrderInvalid: {
            value: { statusCode: 400, message: ExceptionMessages.EXECUTION_ORDER_INVALID },
          },
          maxRulesReached: {
            value: { statusCode: 400, message: ExceptionMessages.MAX_RULE_PER_USER },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: `${ExceptionMessages.DEVICE_NOT_FOUND}; ${ExceptionMessages.USER_NOT_FOUND}`,
    content: {
      'application/json': {
        examples: {
          deviceNotFound: {
            value: { statusCode: 404, message: ExceptionMessages.DEVICE_NOT_FOUND },
          },
          userNotFound: {
            value: { statusCode: 404, message: ExceptionMessages.USER_NOT_FOUND },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 429,
    description: ExceptionMessages.TOO_MANY_REQUESTS,
    content: {
      'application/json': {
        example: { statusCode: 429, message: ExceptionMessages.TOO_MANY_REQUESTS },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'The rule has been successfully created.',
    content: {
      'application/json': {
        examples: {
          createRuleExample: {
            value: {
              success: true,
              data: {
                id: '6',
                userId: '1',
                name: 'Temperature Alert Rule',
                isActive: true,
                condition: {
                  type: 'THRESHOLD',
                  deviceId: '1',
                  metricName: 'temperature',
                  scope: 'CLIENT',
                  operator: '>',
                  value: 80,
                },
                minInterval: 500,
                createdAt: '2026-10-31T11:30:52.680Z',
                updatedAt: null,
                ruleActions: [
                  {
                    id: '6',
                    ruleId: '6',
                    actionType: 'NOTIFICATION',
                    subCondition: {
                      type: 'TIME_RANGE',
                      from: '10:00',
                      to: '23:00',
                      tzOffset: 420,
                    },
                    actionConfig: {
                      channel: 'EMAIL',
                      target: 'admin@example.com',
                      content: 'temperature has reach limit',
                    },
                    executionOrder: 0,
                  },
                ],
              },
            },
          },
        },
      },
    },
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
  @UserRateLimit(RateLimitKey.RuleList)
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
  @ApiResponse({
    status: 401,
    description: `Unauthorized; ${ExceptionMessages.USER_HAS_BEEN_DELETED}`,
    content: {
      'application/json': {
        examples: {
          unauthorized: {
            value: { statusCode: 401, message: 'Unauthorized' },
          },
          userDeleted: {
            value: { statusCode: 401, message: ExceptionMessages.USER_HAS_BEEN_DELETED },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: ExceptionMessages.USER_NOT_FOUND,
    content: {
      'application/json': {
        example: { statusCode: 404, message: ExceptionMessages.USER_NOT_FOUND },
      },
    },
  })
  @ApiResponse({
    status: 429,
    description: ExceptionMessages.TOO_MANY_REQUESTS,
    content: {
      'application/json': {
        example: { statusCode: 429, message: ExceptionMessages.TOO_MANY_REQUESTS },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'List of rules retrieved successfully.',
    content: {
      'application/json': {
        examples: {
          getRulesExample: {
            value: {
              success: true,
              data: [
                {
                  id: '6',
                  userId: '1',
                  name: 'Temperature Alert Rule',
                  isActive: true,
                  condition: {
                    type: 'THRESHOLD',
                    scope: 'CLIENT',
                    value: 80,
                    deviceId: '1',
                    operator: '>',
                    metricName: 'temperature',
                  },
                  minInterval: 500,
                },
              ],
            },
          },
        },
      },
    },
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
  @ApiParam({
    name: 'id',
    required: true,
    type: String,
    description: 'Rule Id (e.g. 1, 2...).',
  })
  @UserRateLimit(RateLimitKey.RuleGetById)
  @ApiOperation({
    summary: 'Get a rule by ID',
    description:
      'Retrieves the details of a specific rule identified by its unique ID. \
      Access is restricted to authorized users only.',
  })
  @ApiResponse({
    status: 401,
    description: `Unauthorized; ${ExceptionMessages.USER_HAS_BEEN_DELETED}`,
    content: {
      'application/json': {
        examples: {
          unauthorized: {
            value: { statusCode: 401, message: 'Unauthorized' },
          },
          userDeleted: {
            value: { statusCode: 401, message: ExceptionMessages.USER_HAS_BEEN_DELETED },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: ExceptionMessages.RULE_NOT_FOUND,
    content: {
      'application/json': {
        example: { statusCode: 404, message: ExceptionMessages.RULE_NOT_FOUND },
      },
    },
  })
  @ApiResponse({
    status: 429,
    description: ExceptionMessages.TOO_MANY_REQUESTS,
    content: {
      'application/json': {
        example: { statusCode: 429, message: ExceptionMessages.TOO_MANY_REQUESTS },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Rule retrieved successfully.',
    content: {
      'application/json': {
        examples: {
          getRuleByIdExample: {
            value: {
              success: true,
              data: {
                id: '6',
                userId: '1',
                name: 'Temperature Alert Rule',
                isActive: true,
                condition: {
                  type: 'THRESHOLD',
                  scope: 'CLIENT',
                  value: 80,
                  deviceId: '1',
                  operator: '>',
                  metricName: 'temperature',
                },
                minInterval: 500,
                user: {
                  id: '1',
                  email: 'admin@example.com',
                  name: 'Super Admin',
                  role: 'SUPER_ADMIN',
                },
                ruleActions: [
                  {
                    id: '6',
                    ruleId: '6',
                    actionType: 'NOTIFICATION',
                    subCondition: {
                      to: '23:00',
                      from: '10:00',
                      type: 'TIME_RANGE',
                      tzOffset: 420,
                    },
                    actionConfig: {
                      target: 'admin@example.com',
                      channel: 'EMAIL',
                      content: 'temperature has reach limit',
                    },
                    executionOrder: 0,
                  },
                ],
              },
            },
          },
        },
      },
    },
  })
  async getRuleByDeviceId(
    @CurrentUser() currentUserdto: CurrentUserDto,
    @Param() param: bigIntIdDto,
  ): Promise<{ success: boolean; data: Rule }> {
    const rules = await this.ruleService.getRuleById(param.id, currentUserdto);
    return {
      success: true,
      data: rules,
    };
  }

  @Put(':id')
  @ApiParam({
    name: 'id',
    required: true,
    type: String,
    description: 'Rule Id (e.g. 1, 2...).',
  })
  @UserRateLimit(RateLimitKey.RuleUpdate)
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
  @ApiResponse({
    status: 401,
    description: `Unauthorized; ${ExceptionMessages.USER_HAS_BEEN_DELETED}`,
    content: {
      'application/json': {
        examples: {
          unauthorized: {
            value: { statusCode: 401, message: 'Unauthorized' },
          },
          userDeleted: {
            value: { statusCode: 401, message: ExceptionMessages.USER_HAS_BEEN_DELETED },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: ExceptionMessages.EXECUTION_ORDER_INVALID,
  })
  @ApiResponse({
    status: 404,
    description: `${ExceptionMessages.RULE_NOT_FOUND}; ${ExceptionMessages.DEVICE_NOT_FOUND}; ${ExceptionMessages.USER_NOT_FOUND}`,
  })
  @ApiResponse({
    status: 429,
    description: ExceptionMessages.TOO_MANY_REQUESTS,
    content: {
      'application/json': {
        example: { statusCode: 429, message: ExceptionMessages.TOO_MANY_REQUESTS },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Rule updated successfully.',
    content: {
      'application/json': {
        examples: {
          updateRuleExample: {
            value: {
              success: true,
              data: {
                id: '6',
                userId: '1',
                name: 'Temperature Alert Rule',
                condition: {
                  type: 'THRESHOLD',
                  deviceId: '1',
                  metricName: 'temperature',
                  scope: 'CLIENT',
                  operator: '>',
                  value: 80,
                },
                minInterval: 500,
                isActive: true,
                updatedAt: '2026-10-31T11:38:03.177Z',
                ruleActions: [
                  {
                    id: '7',
                    ruleId: '6',
                    actionType: 'NOTIFICATION',
                    subCondition: {
                      type: 'TIME_RANGE',
                      from: '10:00',
                      to: '23:00',
                      tzOffset: 420,
                    },
                    actionConfig: {
                      channel: 'EMAIL',
                      target: 'admin@example.com',
                      content: 'temperature has reach limit',
                    },
                    executionOrder: 0,
                  },
                ],
              },
            },
          },
        },
      },
    },
  })
  async updateRule(
    @CurrentUser() currentUserdto: CurrentUserDto,
    @Body() body: UpdateRuleDto,
    @Param() param: bigIntIdDto,
  ): Promise<{ success: boolean; data: Rule }> {
    const updatedRule = await this.ruleService.updateRule(param.id, body, currentUserdto);
    return {
      success: true,
      data: updatedRule,
    };
  }

  @Delete(':id')
  @ApiParam({
    name: 'id',
    required: true,
    type: String,
    description: 'Rule Id (e.g. 1, 2...).',
  })
  @UserRateLimit(RateLimitKey.RuleDelete)
  @ApiOperation({
    summary: 'Delete a rule',
    description: 'Deletes the rule identified by its unique ID. Only authorized users can perform this action.',
  })
  @ApiResponse({
    status: 401,
    description: `Unauthorized; ${ExceptionMessages.USER_HAS_BEEN_DELETED}`,
    content: {
      'application/json': {
        examples: {
          unauthorized: {
            value: { statusCode: 401, message: 'Unauthorized' },
          },
          userDeleted: {
            value: { statusCode: 401, message: ExceptionMessages.USER_HAS_BEEN_DELETED },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 403,
    description: ExceptionMessages.DELETE_RULE_FAILED,
  })
  @ApiResponse({
    status: 404,
    description: ExceptionMessages.RULE_NOT_FOUND,
    content: {
      'application/json': {
        example: { statusCode: 404, message: ExceptionMessages.RULE_NOT_FOUND },
      },
    },
  })
  @ApiResponse({
    status: 429,
    description: ExceptionMessages.TOO_MANY_REQUESTS,
    content: {
      'application/json': {
        example: { statusCode: 429, message: ExceptionMessages.TOO_MANY_REQUESTS },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Rule deleted successfully.',
    content: {
      'application/json': {
        examples: {
          deleteRuleExample: {
            value: {
              success: true,
            },
          },
        },
      },
    },
  })
  async deleteRule(
    @CurrentUser() currentUserdto: CurrentUserDto,
    @Param() param: bigIntIdDto,
  ): Promise<{ success: boolean }> {
    await this.ruleService.deleteRule(param.id, currentUserdto);
    return { success: true };
  }
}
