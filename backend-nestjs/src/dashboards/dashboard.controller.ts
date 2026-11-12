import { CurrentUser } from '@/auth/decorators/current-user.decorator';
import { UserRateLimit } from '@/rate-limit/constants/rate-limit.data';
import { UserRateLimitGuard } from '@/rate-limit/guards/user-rate-limit.guard';
import { ApiV1Prefix } from '@/shared/configs/api-prefix.config';
import { CurrentUserDto } from '@/users/dto/user.dto';
import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiBody, ApiExcludeController, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { CreateDashboardDto } from './constants/dashboard.dto';
import {
  dashboardCustomExample,
  dashboardPresetExample1,
  dashboardPresetExample2,
} from './constants/dashboard.example';
import { DashboardService } from './dashboard.service';
import { Dashboard } from './entities/dashboard.entity';

@ApiExcludeController()
@Controller(`${ApiV1Prefix}/dashboards`)
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), UserRateLimitGuard)
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Post()
  @UserRateLimit(4, 5)
  @ApiOperation({
    summary: 'Create or update user dashboard',
    description: 'Upsert dashboard configuration for the current user. Each user can only have one dashboard.',
  })
  @ApiBody({
    description: 'Update dash board',
    examples: {
      'Full Preset': { value: dashboardPresetExample2 },
      'Single Toggle': { value: dashboardPresetExample1 },
      'Custom HTML': { value: dashboardCustomExample },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'The rule has been successfully created.',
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
  ): Promise<{ success: boolean }> {
    await this.dashboardService.updateDashboard(body, currentUser.id);
    return { success: true };
  }

  @Get()
  @UserRateLimit(4, 5)
  @ApiOperation({
    summary: 'Get current user dashboard',
    description:
      'Retrieve the dashboard configuration of the current user based on the `userId` from the JWT payload. Returns `null` if the user has not created a dashboard yet.',
  })
  @ApiResponse({
    status: 201,
    description: 'The rule has been successfully created.',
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
  ): Promise<{ success: boolean; data: Partial<Dashboard> | null }> {
    const data = await this.dashboardService.getDashboard(currentUser.id);
    return {
      success: true,
      data,
    };
  }
}
