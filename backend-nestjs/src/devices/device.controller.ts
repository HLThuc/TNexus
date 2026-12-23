import { CurrentUser } from '@/auth/decorators/current-user.decorator';
import { RateLimitKey } from '@/rate-limit/constants/rate-limit-key';
import { UserRateLimit } from '@/rate-limit/constants/rate-limit.data';
import { UserRateLimitGuard } from '@/rate-limit/guards/user-rate-limit.guard';
import { ApiV1Prefix } from '@/shared/configs/api-prefix.config';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { bigIntIdDto } from '@/shared/dto/common.dto';
import { PaginationResponse } from '@/shared/dto/pagination.dto';
import { CurrentUserDto } from '@/users/dto/user.dto';
import { Body, Controller, Delete, Get, Logger, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { DeviceData } from './constants/device.data';
import { DeviceService } from './device.service';
import { CreateDeviceDto, GetDevicePagiDto, UpdateDeviceDto } from './dto/device.dto';

@ApiTags('3. devices')
@Controller(`${ApiV1Prefix}/devices`)
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), UserRateLimitGuard)
export class DeviceController {
  private logger = new Logger(DeviceController.name);

  constructor(private readonly deviceService: DeviceService) {}

  @Post()
  @UserRateLimit(RateLimitKey.DeviceCreate)
  @ApiOperation({
    summary: 'Create a new device',
    description: 'Creates a new device for the specified user or current user if no user ID is provided.',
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
    description: `${ExceptionMessages.MAX_DEVICES_REACHED}; ${ExceptionMessages.CREATE_DEVICE_FAILED}`,
    content: {
      'application/json': {
        examples: {
          maxDevicesReached: {
            value: { statusCode: 400, message: ExceptionMessages.MAX_DEVICES_REACHED },
          },
          createDeviceFailed: {
            value: { statusCode: 400, message: ExceptionMessages.CREATE_DEVICE_FAILED },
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
    status: 201,
    description: 'Device created successfully',
    content: {
      'application/json': {
        examples: {
          createExample: {
            value: {
              success: true,
              data: {
                id: '5',
                name: 'Device name',
                status: 'offline',
                token: 'dcf6c572-ce0f-47cc-b41b-a87e5ca4223f',
                userId: '1',
              },
            },
          },
        },
      },
    },
  })
  async createDevice(
    @CurrentUser() currentUser: CurrentUserDto,
    @Body() body: CreateDeviceDto,
  ): Promise<{ success: boolean; data: DeviceData }> {
    const newDevice = await this.deviceService.createDevice(body, currentUser);
    return {
      success: true,
      data: newDevice,
    };
  }

  @Get()
  @UserRateLimit(RateLimitKey.DeviceList)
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
    description: ExceptionMessages.PAGE_OUT_OF_RANGE,
    content: {
      'application/json': {
        example: {
          statusCode: 400,
          message: ExceptionMessages.PAGE_OUT_OF_RANGE,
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
    description: 'Devices retrieved successfully',
    content: {
      'application/json': {
        examples: {
          getExample: {
            value: {
              success: true,
              data: [
                {
                  id: '4',
                  userId: '1',
                  name: 'Device name 1',
                  token: '161782e4-8dbf-420a-9699-0f3adab98067',
                  status: 'offline',
                },
                {
                  id: '5',
                  userId: '1',
                  name: 'Device name 2',
                  token: 'dcf6c572-ce0f-47cc-b41b-a87e5ca4223f',
                  status: 'offline',
                },
              ],
              pagination: {
                page: 1,
                limit: 10,
                totalPage: 1,
                totalItem: 2,
                canNext: false,
                canPrev: false,
              },
            },
          },
        },
      },
    },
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
  @ApiParam({
    name: 'id',
    required: true,
    type: String,
    description: 'Device Id (e.g. 1, 2...).',
  })
  @ApiOperation({
    summary: 'Retrieve a specific device',
    description: 'Retrieve device data based on the device ID.',
  })
  @UserRateLimit(RateLimitKey.DeviceGetById)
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
    description: ExceptionMessages.DEVICE_NOT_FOUND,
    content: {
      'application/json': {
        example: { statusCode: 404, message: ExceptionMessages.DEVICE_NOT_FOUND },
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
    description: 'Device retrieved successfully',
    content: {
      'application/json': {
        examples: {
          getExample: {
            value: {
              success: true,
              data: {
                id: '1',
                name: 'Device1',
                status: 'offline',
                token: 'f7c217d6-d4f5-4e17-b2b7-6fd3d6bbc595',
                userId: '1',
                user: {
                  id: '1',
                  parentId: null,
                  email: 'admin@example.com',
                  name: 'Super Admin',
                  role: 'SUPER_ADMIN',
                  status: 'ACTIVE',
                  createdAt: '2026-11-06T05:45:41.000Z',
                },
              },
            },
          },
        },
      },
    },
  })
  async getDeviceById(
    @CurrentUser() currentUser: CurrentUserDto,
    @Param() param: bigIntIdDto,
  ): Promise<{ success: boolean; data: DeviceData }> {
    const device = await this.deviceService.getDeviceById(param.id, currentUser);
    return {
      success: true,
      data: device,
    };
  }

  @Patch(':id')
  @ApiParam({
    name: 'id',
    required: true,
    type: String,
    description: 'Device Id (e.g. 1, 2...).',
  })
  @UserRateLimit(RateLimitKey.DeviceUpdate)
  @ApiOperation({
    summary: 'Update a device',
    description:
      'Updates an existing device. If the current user is not admin, they can only update their own devices.',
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
    description: ExceptionMessages.UPDATE_FIELDS_REQUIRED,
    content: {
      'application/json': {
        example: { statusCode: 400, message: ExceptionMessages.UPDATE_FIELDS_REQUIRED },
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
    status: 200,
    description: 'Device updated successfully',
    content: {
      'application/json': {
        examples: {
          updateExample: {
            value: {
              success: true,
              data: {
                id: '5',
                name: 'Device1',
                status: 'offline',
                token: 'dcf6c572-ce0f-47cc-b41b-a87e5ca4223f',
                userId: '1',
                updatedAt: '2026-10-31T09:58:24.375Z',
              },
            },
          },
        },
      },
    },
  })
  async updateDevice(
    @CurrentUser() currentUser: CurrentUserDto,
    @Body() body: UpdateDeviceDto,
    @Param() param: bigIntIdDto,
  ): Promise<{ success: boolean; data: DeviceData }> {
    const updatedDevice = await this.deviceService.updateDevice(param.id, body, currentUser);
    return {
      success: true,
      data: updatedDevice,
    };
  }

  @Delete(':id')
  @ApiParam({
    name: 'id',
    required: true,
    type: String,
    description: 'Device Id (e.g. 1, 2...).',
  })
  @UserRateLimit(RateLimitKey.DeviceDelete)
  @ApiOperation({
    summary: 'Delete a device',
    description: 'Deletes the specified device by ID.',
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
    description: ExceptionMessages.DELETE_DEVICE_FAILED,
    content: {
      'application/json': {
        example: { statusCode: 400, message: ExceptionMessages.DELETE_DEVICE_FAILED },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: ExceptionMessages.DEVICE_NOT_FOUND,
    content: {
      'application/json': {
        example: { statusCode: 404, message: ExceptionMessages.DEVICE_NOT_FOUND },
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
    description: 'Device deleted successfully',
    content: {
      'application/json': {
        examples: {
          deleteExample: {
            value: {
              success: true,
            },
          },
        },
      },
    },
  })
  async deleteDevice(
    @CurrentUser() currentUser: CurrentUserDto,
    @Param() param: bigIntIdDto,
  ): Promise<{ success: boolean }> {
    await this.deviceService.deleteDevice(currentUser, param.id);
    return { success: true };
  }
}
