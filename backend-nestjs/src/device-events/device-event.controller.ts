import { CurrentUser } from '@/auth/decorators/current-user.decorator';
import { RolesGuard } from '@/auth/guards/roles.guard';
import { CurrentUserDto } from '@/users/dto/user.dto';
import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { DeviceEventService } from './device-event.service';
import { GetDeviceEventDto } from './dto/device-event.dto';

@ApiTags('8. DeviceEvents')
@Controller('device_events')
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
    type: Number,
    description: 'last device event id got in last request, use for lazy loading',
  })
  async getDeviceEvents(@CurrentUser() currentUser: CurrentUserDto, @Query() query: GetDeviceEventDto) {
    return await this.deviceEventService.getEventsOfUsers(query, currentUser);
  }
}
