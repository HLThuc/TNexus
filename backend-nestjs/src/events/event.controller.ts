import { CurrentUser } from '@/auth/decorators/current-user.decorator';
import { UserRateLimit } from '@/rate-limit/constants/rate-limit.data';
import { UserRateLimitGuard } from '@/rate-limit/guards/user-rate-limit.guard';
import { ApiV1Prefix } from '@/shared/configs/api-prefix.config';
import { NotEmptyPipe } from '@/shared/pipes/not-empty.pipe';
import { CurrentUserDto } from '@/users/dto/user.dto';
import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { GetEventDto, UptoIdDto } from './dto/event.dto';
import { Event } from './entities/event.entity';
import { EventService } from './event.service';

@ApiTags('8. notifications')
@Controller(`${ApiV1Prefix}/notifications`)
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), UserRateLimitGuard)
export class EventController {
  constructor(private readonly eventService: EventService) {}

  @Get()
  @UserRateLimit(3, 5)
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
              lastId: '39',
            },
          },
        },
      },
    },
  })
  async getEvents(
    @CurrentUser() currentUser: CurrentUserDto,
    @Query() query: GetEventDto,
  ): Promise<{ success: boolean; data: Event[]; count: number; lastId: string | null }> {
    const result = await this.eventService.getEventsOfUsers(query, currentUser);
    return { success: true, ...result };
  }

  @Patch(':id')
  @UserRateLimit(15, 10)
  @ApiOperation({
    summary: 'Mark device event as read',
    description: 'Update a specific device event to mark it as read by the current user.',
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
    @Param('id', NotEmptyPipe) id: string,
  ): Promise<{ success: boolean }> {
    const success = await this.eventService.setEventToRead(currentUser.id, id);
    return { success };
  }

  @Post('read-pointer')
  @UserRateLimit(15, 10)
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
