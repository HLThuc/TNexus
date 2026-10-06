import { CurrentUser } from '@/auth/decorators/current-user.decorator';
import { RolesGuard } from '@/auth/guards/roles.guard';
import { CurrentUserDto } from '@/users/dto/user.dto';
import { Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { DeviceEventService } from './device-event.service';
import { GetDeviceEventDto } from './dto/device-event.dto';
import { DeviceEvent } from './entities/device-event.entity';

@ApiTags('8. DeviceEvents')
@Controller('device-events')
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class DeviceEventController {
  constructor(private readonly deviceEventService: DeviceEventService) {}

  @Get()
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
  async getDeviceEvents(
    @CurrentUser() currentUser: CurrentUserDto,
    @Query() query: GetDeviceEventDto,
  ): Promise<{ success: boolean; data: DeviceEvent[] }> {
    const data = await this.deviceEventService.getEventsOfUsers(query, currentUser);
    return { success: true, data };
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Mark device event as read',
    description: 'Update a specific device event to mark it as read by the current user.',
  })
  async setRead(@CurrentUser() currentUser: CurrentUserDto, @Param('id') id: string): Promise<{ success: boolean }> {
    const success = await this.deviceEventService.setEventToRead(currentUser.id, id);
    return { success };
  }
}
