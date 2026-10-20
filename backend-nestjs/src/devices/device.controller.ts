import { CurrentUser } from '@/auth/decorators/current-user.decorator';
import { UserRateLimit } from '@/rate-limit/constants/rate-limit.data';
import { UserRateLimitGuard } from '@/rate-limit/guards/user-rate-limit.guard';
import { ApiV1Prefix } from '@/shared/configs/api-prefix.config';
import { PaginationResponse } from '@/shared/dtos/pagination.dto';
import { NotEmptyPipe } from '@/shared/pipes/not-empty.pipe';
import { CurrentUserDto } from '@/users/dto/user.dto';
import { Body, Controller, Delete, Get, Logger, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { DeviceData } from './constants/device.data';
import { DeviceService } from './device.service';
import { CreateDeviceDto, GetDevicePagiDto, UpdateDeviceDto } from './dto/device.dto';
import { Device } from './entities/device.entity';

@ApiTags('3. devices')
@Controller(`${ApiV1Prefix}/devices`)
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), UserRateLimitGuard)
export class DeviceController {
  private logger = new Logger(DeviceController.name);

  constructor(private readonly deviceService: DeviceService) {}

  @Post()
  @UserRateLimit(4, 60)
  @ApiOperation({
    summary: 'Create a new device',
    description: 'Creates a new device for the specified user or current user if no user ID is provided.',
  })
  async createDevice(
    @CurrentUser() currentUser: CurrentUserDto,
    @Body() body: CreateDeviceDto,
  ): Promise<{ success: boolean; data: Device }> {
    const newDevice = await this.deviceService.createDevice(body, currentUser);
    return {
      success: true,
      data: newDevice,
    };
  }

  @Get()
  @UserRateLimit(10, 60)
  @ApiOperation({
    summary: 'Retrieve devices',
    description:
      'Fetches a list of devices for the specified user or current user if no user ID is provided. Supports pagination.',
  })
  @ApiQuery({
    name: 'userId',
    required: false,
    type: Number,
    description: "user ID (If not provided, the current user's ID will be used)",
  })
  @ApiQuery({
    name: 'page',
    required: false,
    type: Number,
    description: 'Page number (e.g. 1, 2...). Default: 1',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Number of items per page (e.g. 10, 20...). Default: 10',
  })
  async getDevice(
    @CurrentUser() currentUser: CurrentUserDto,
    @Query() query: GetDevicePagiDto,
  ): Promise<{
    success: boolean;
    data: DeviceData[];
    pagination: PaginationResponse;
  }> {
    const { userId, limit, page } = query;
    const res = await this.deviceService.getDeviceFromUserId(userId, currentUser, page || 1, limit || 10);
    return {
      success: true,
      ...res,
    };
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Retrieve a specific device',
    description: 'Retrieve device data based on the device ID.',
  })
  @UserRateLimit(10, 60)
  async getDeviceById(
    @CurrentUser() currentUser: CurrentUserDto,
    @Param('id', NotEmptyPipe) id: string,
  ): Promise<{ success: boolean; data: DeviceData }> {
    const device = await this.deviceService.getDeviceById(id, currentUser);
    return {
      success: true,
      data: device,
    };
  }

  @Patch(':id')
  @UserRateLimit(5, 60)
  @ApiOperation({
    summary: 'Update a device',
    description:
      'Updates an existing device. If the current user is not admin, they can only update their own devices.',
  })
  async updateDevice(
    @CurrentUser() currentUser: CurrentUserDto,
    @Body() body: UpdateDeviceDto,
    @Param('id', NotEmptyPipe) id: string,
  ): Promise<{ success: boolean; data: DeviceData }> {
    const updatedDevice = await this.deviceService.updateDevice(id, body, currentUser);
    return {
      success: true,
      data: updatedDevice,
    };
  }

  @Delete(':id')
  @UserRateLimit(8, 60)
  @ApiOperation({
    summary: 'Delete a device',
    description: 'Deletes the specified device by ID.',
  })
  async deleteDevice(
    @CurrentUser() currentUser: CurrentUserDto,
    @Param('id', NotEmptyPipe) id: string,
  ): Promise<{ success: boolean }> {
    await this.deviceService.deleteDevice(currentUser, id);
    return { success: true };
  }
}
