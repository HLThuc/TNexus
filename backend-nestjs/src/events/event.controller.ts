import { CurrentUser } from '@/auth/decorators/current-user.decorator';
import { RateLimitKey } from '@/rate-limit/constants/rate-limit-key';
import { UserRateLimit } from '@/rate-limit/constants/rate-limit.data';
import { UserRateLimitGuard } from '@/rate-limit/guards/user-rate-limit.guard';
import { ApiV1Prefix } from '@/shared/configs/api-prefix.config';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { bigIntIdDto } from '@/shared/dto/common.dto';
import { CurrentUserDto } from '@/users/dto/user.dto';
import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { EventFilterEnum, GetEventResponse } from './constants/event.data';
import { EventFilterDto, GetEventDto, UptoIdDto } from './dto/event.dto';
import { EventService } from './event.service';

@ApiTags('8. notifications')
@Controller(`${ApiV1Prefix}/notifications`)
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), UserRateLimitGuard)
export class EventController {
  constructor(private readonly eventService: EventService) {}

  @Get('count')
  @ApiQuery({
    name: 'filter',
    required: false,
    type: String,
    enum: EventFilterEnum,
    description: 'filter type of event for this request, default ALL',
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
    description: 'Success response for getting events',
    content: {
      'application/json': {
        examples: {
          successExample: {
            value: {
              success: true,
              data: {
                count: 42,
              },
            },
          },
        },
      },
    },
  })
  @ApiOperation({
    summary: 'Get notification count',
    description: 'Retrieves the total number of notifications for a user, optionally filtered by type.',
  })
  @UserRateLimit(RateLimitKey.EventCount)
  async getCount(
    @CurrentUser() CurrentUser: CurrentUserDto,
    @Query() query: EventFilterDto,
  ): Promise<{ success: boolean; data: { count: number } }> {
    const res = await this.eventService.getEventCountOfUser(CurrentUser.id, query.filter || EventFilterEnum.ALL);
    return { success: true, data: { count: res.count } };
  }

  @Get()
  @UserRateLimit(RateLimitKey.EventList)
  @ApiQuery({
    name: 'userId',
    required: false,
    type: String,
    description: 'userId',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'the limit number of event for this request',
  })
  @ApiQuery({
    name: 'filter',
    required: false,
    type: String,
    enum: EventFilterEnum,
    description: 'filter type of event for this request, default ALL',
  })
  @ApiQuery({
    name: 'lastId',
    required: false,
    type: String,
    description: 'last device event id got in last request, use for lazy loading',
  })
  @ApiOperation({
    summary: 'Get device events',
    description:
      'Retrieve a list of device events, optionally filtered by user ID, with pagination support using limit and lastId parameters.',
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
    description: 'Success response for getting events',
    content: {
      'application/json': {
        examples: {
          successExample: {
            value: {
              success: true,
              data: [
                {
                  id: '6',
                  isRead: true,
                  type: 'DEVICE_OFFLINE',
                  status: 'ACTIVE',
                  message: 'device Device1 is offline',
                  detail: {
                    deviceId: '1',
                  },
                  timestamp: '2026-11-02T08:33:33.738Z',
                },
                {
                  id: '7',
                  isRead: true,
                  type: 'DEVICE_ONLINE',
                  status: 'ACTIVE',
                  message: 'device Device1 is now online',
                  detail: {
                    deviceId: '1',
                  },
                  timestamp: '2026-11-02T08:35:55.082Z',
                },
              ],
              count: 34,
              finalEventId: '39',
            },
          },
        },
      },
    },
  })
  async getEvents(
    @CurrentUser() currentUser: CurrentUserDto,
    @Query() query: GetEventDto,
  ): Promise<{ success: boolean } & GetEventResponse> {
    const result = await this.eventService.getEventsOfUser(query, currentUser.id);
    return { success: true, ...result };
  }

  @Patch(':id')
  @ApiParam({
    name: 'id',
    required: true,
    type: String,
    description: 'Event Id (e.g. 1, 2...).',
  })
  @UserRateLimit(RateLimitKey.EventMarkAsReadById)
  @ApiOperation({
    summary: 'Mark device event as read',
    description: 'Update a specific device event to mark it as read by the current user.',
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
    description: 'Success response for marking event as read',
    content: {
      'application/json': {
        examples: {
          successExample: {
            value: {
              success: true,
            },
          },
        },
      },
    },
  })
  async setRead(
    @CurrentUser() currentUser: CurrentUserDto,
    @Param() param: bigIntIdDto,
  ): Promise<{ success: boolean }> {
    const success = await this.eventService.setEventToRead(currentUser.id, param.id);
    return { success };
  }

  @Post('read-pointer')
  @UserRateLimit(RateLimitKey.EventMarkAllAsRead)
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
    description: 'Success response for marking all events as read',
    content: {
      'application/json': {
        examples: {
          successExample: {
            value: {
              success: true,
            },
          },
        },
      },
    },
  })
  async markAllAsRead(
    @CurrentUser() currentUser: CurrentUserDto,
    @Body() query: UptoIdDto,
  ): Promise<{ success: boolean }> {
    await this.eventService.markAllAsRead(currentUser, query.uptoId);
    return { success: true };
  }
}
