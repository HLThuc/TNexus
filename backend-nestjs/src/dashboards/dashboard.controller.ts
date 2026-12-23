import { CurrentUser } from '@/auth/decorators/current-user.decorator';
import { RateLimitKey } from '@/rate-limit/constants/rate-limit-key';
import { UserRateLimit } from '@/rate-limit/constants/rate-limit.data';
import { UserRateLimitGuard } from '@/rate-limit/guards/user-rate-limit.guard';
import { ApiV1Prefix } from '@/shared/configs/api-prefix.config';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { bigIntIdDto } from '@/shared/dto/common.dto';
import { CursorBasedPagiResponse } from '@/shared/dto/pagination.dto';
import { CurrentUserDto } from '@/users/dto/user.dto';
import { Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiBody,
  ApiExcludeController,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { GetDashboardData } from './constants/dashboard.data';
import {
  dashboardCustomExample,
  dashboardPresetExample1,
  dashboardPresetExample2,
  emptyDashboard,
} from './constants/dashboard.example';
import { DashboardService } from './dashboard.service';
import { CreateDashboardDto, ListDashboardDto } from './dto/dashboard.dto';
import { Dashboard } from './entities/dashboard.entity';

@ApiTags('9.2 dashboard')
@ApiExcludeController(process.env.ENVIRONMENT !== 'development')
@Controller(`${ApiV1Prefix}/dashboards`)
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), UserRateLimitGuard)
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Post()
  @UserRateLimit(RateLimitKey.DashboardCreate)
  @ApiOperation({
    summary: 'Create a dashboard',
    description: '',
  })
  @ApiBody({
    description: 'Update dash board',
    examples: {
      Dashboard: { value: emptyDashboard },
      'Full Preset': { value: dashboardPresetExample2 },
      'Single Toggle': { value: dashboardPresetExample1 },
      'Custom HTML': { value: dashboardCustomExample },
    },
  })
  @ApiResponse({
    status: 401,
    description: ExceptionMessages.USER_HAS_BEEN_DELETED,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
  })
  @ApiResponse({
    status: 400,
    description: ExceptionMessages.MAX_DASHBOARDS_REACHED,
  })
  @ApiResponse({
    status: 404,
    description: ExceptionMessages.USER_NOT_FOUND,
  })
  @ApiResponse({
    status: 429,
    description: ExceptionMessages.TOO_MANY_REQUESTS,
  })
  @ApiResponse({
    status: 201,
    description: '',
    content: {
      'application/json': {
        examples: {
          createOrUpdateDashBoard: {
            value: { success: true },
          },
        },
      },
    },
  })
  async createDashboard(
    @Body() body: CreateDashboardDto,
    @CurrentUser() currentUser: CurrentUserDto,
  ): Promise<{ success: boolean; data: Dashboard }> {
    const data = await this.dashboardService.createDashboard(body, currentUser);
    return { success: true, data };
  }

  @Get()
  @UserRateLimit(RateLimitKey.DashboardList)
  @ApiOperation({
    summary: 'List dashboard',
    description: 'Retrieve the list of the dashboard',
  })
  @ApiQuery({
    name: 'lastId',
    required: false,
    type: String,
    description: 'last item id (e.g. 1, 2...). Default: use page',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Number of items per page (e.g. 10, 20...). Default: 10',
  })
  @ApiQuery({
    name: 'keyword',
    required: false,
    type: String,
    description: 'search keywords, search by name, case-insensitive',
  })
  @ApiResponse({
    status: 401,
    description: ExceptionMessages.USER_HAS_BEEN_DELETED,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
  })
  @ApiResponse({
    status: 429,
    description: ExceptionMessages.TOO_MANY_REQUESTS,
  })
  async listDashboard(
    @Query() query: ListDashboardDto,
    @CurrentUser() currentUser: CurrentUserDto,
  ): Promise<{ success: boolean; data: Dashboard[]; pagination: CursorBasedPagiResponse }> {
    const result = await this.dashboardService.listDashboard(query, currentUser);
    return { success: true, ...result };
  }

  @Get(':id')
  @UserRateLimit(RateLimitKey.DashboardGetById)
  @ApiParam({
    name: 'id',
    required: true,
    type: String,
    description: 'dashboard id (e.g. 1, 2...)',
  })
  @ApiOperation({
    summary: 'Get dashboard detail',
    description: 'Retrieve the dashboard detail configuration',
  })
  @ApiResponse({
    status: 401,
    description: ExceptionMessages.USER_HAS_BEEN_DELETED,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
  })
  @ApiResponse({
    status: 404,
    description: ExceptionMessages.DASHBOARD_NOT_FOUND,
  })
  @ApiResponse({
    status: 429,
    description: ExceptionMessages.TOO_MANY_REQUESTS,
  })
  @ApiResponse({
    status: 201,
    description: '',
    content: {
      'application/json': {
        examples: {
          presetDashboardWithNullHtml: {
            value: {
              success: true,
              data: {
                name: 'my first dashboard',
                isCustom: false,
                presetConfig: [
                  {
                    name: 'bedroom light',
                    type: 'TOGGLE_BUTTON',
                    layout: {
                      x: 0,
                      y: 0,
                      width: 2,
                      height: 1,
                    },
                    target: {
                      scope: 'SHARED_ATTRIBUTE',
                      onValue: 'ok',
                      deviceId: 'dev_12345',
                      offValue: 'not_ok',
                      metricName: 'switch_state',
                    },
                  },
                ],
                customHtml: null,
              },
            },
          },
          presetDashboard: {
            value: {
              success: true,
              data: {
                name: 'my first dashboard',
                isCustom: true,
                presetConfig: [
                  {
                    name: 'bedroom light',
                    type: 'TOGGLE_BUTTON',
                    layout: {
                      x: 0,
                      y: 0,
                      width: 2,
                      height: 1,
                    },
                    target: {
                      scope: 'SHARED_ATTRIBUTE',
                      onValue: 'ok',
                      deviceId: 'dev_12345',
                      offValue: 'not_ok',
                      metricName: 'switch_state',
                    },
                  },
                ],
                customHtml: '<div><h1>Hello</h1><script>console.log("custom")</script></div>',
              },
            },
          },
          customDashboardWithNullPreset: {
            value: {
              success: true,
              data: {
                name: 'my first dashboard',
                isCustom: true,
                presetConfig: null,
                customHtml: '<div><h1>Hello</h1><script>console.log("custom")</script></div>',
              },
            },
          },
          customDashboard: {
            value: {
              success: true,
              data: {
                name: 'my first dashboard',
                isCustom: true,
                presetConfig: [
                  {
                    name: 'bedroom light',
                    type: 'TOGGLE_BUTTON',
                    layout: {
                      x: 0,
                      y: 0,
                      width: 2,
                      height: 1,
                    },
                    target: {
                      scope: 'SHARED_ATTRIBUTE',
                      onValue: 'ok',
                      deviceId: 'dev_12345',
                      offValue: 'not_ok',
                      metricName: 'switch_state',
                    },
                  },
                ],
                customHtml: '<div><h1>Hello</h1><script>console.log("custom")</script></div>',
              },
            },
          },
        },
      },
    },
  })
  async getDashboard(
    @CurrentUser() currentUser: CurrentUserDto,
    @Param() param: bigIntIdDto,
  ): Promise<{ success: boolean; data: GetDashboardData }> {
    const data = await this.dashboardService.getDashboard(param.id, currentUser);
    return {
      success: true,
      data,
    };
  }

  @Put(':id')
  @UserRateLimit(RateLimitKey.DashboardUpdate)
  @ApiParam({
    name: 'id',
    required: true,
    type: String,
    description: 'dashboard id (e.g. 1, 2...)',
  })
  @ApiOperation({
    summary: 'Update dashboard',
    description: '',
  })
  @ApiBody({
    description: 'Update dashboard',
    examples: {
      'Full Preset': { value: dashboardPresetExample2 },
      'Single Toggle': { value: dashboardPresetExample1 },
      'Custom HTML': { value: dashboardCustomExample },
    },
  })
  @ApiResponse({
    status: 401,
    description: ExceptionMessages.USER_HAS_BEEN_DELETED,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
  })
  @ApiResponse({
    status: 404,
    description: ExceptionMessages.DASHBOARD_NOT_FOUND,
  })
  @ApiResponse({
    status: 429,
    description: ExceptionMessages.TOO_MANY_REQUESTS,
  })
  @ApiResponse({
    status: 201,
    description: '',
    content: {
      'application/json': {
        examples: {
          createOrUpdateDashBoard: {
            value: { success: true },
          },
        },
      },
    },
  })
  async updateDashboard(
    @Body() body: CreateDashboardDto,
    @CurrentUser() currentUser: CurrentUserDto,
    @Param() param: bigIntIdDto,
  ): Promise<{ success: boolean }> {
    await this.dashboardService.updateDashboard(param.id, body, currentUser);
    return { success: true };
  }

  @Delete(':id')
  @UserRateLimit(RateLimitKey.DashboardDelete)
  @ApiParam({
    name: 'id',
    required: true,
    type: String,
    description: 'dashboard id (e.g. 1, 2...)',
  })
  @ApiResponse({
    status: 401,
    description: ExceptionMessages.USER_HAS_BEEN_DELETED,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
  })
  @ApiResponse({
    status: 404,
    description: ExceptionMessages.DASHBOARD_NOT_FOUND,
  })
  @ApiResponse({
    status: 429,
    description: ExceptionMessages.TOO_MANY_REQUESTS,
  })
  async deleteDashboard(@CurrentUser() currentUser: CurrentUserDto, @Param() param: bigIntIdDto) {
    const sucess = await this.dashboardService.deleteDashboard(param.id, currentUser);
    return { sucess };
  }
}
