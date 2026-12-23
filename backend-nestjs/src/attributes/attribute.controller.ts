import { CurrentUser } from '@/auth/decorators/current-user.decorator';
import { RateLimitKey } from '@/rate-limit/constants/rate-limit-key';
import { DeviceRateLimit, RateLimitExtraKey } from '@/rate-limit/constants/rate-limit.data';
import { DeviceRateLimitGuard } from '@/rate-limit/guards/device-rate-limit.guard';
import { ApiV1Prefix } from '@/shared/configs/api-prefix.config';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { CurrentUserDto } from '@/users/dto/user.dto';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AttributeService } from './attribute.service';
import { AttributeData, AttributeScopeEnum } from './constants/attribute.data';
import { DeleteAttributeDto, GetAttributeDto, GetSetAttDto, SaveAttributeDto } from './dto/attribute.dto';

@ApiTags('5. attributes')
@Controller(`${ApiV1Prefix}/attributes`)
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), DeviceRateLimitGuard)
export class AttributeController {
  constructor(private readonly attributeService: AttributeService) {}

  @Post(':scope/devices/:deviceId')
  @DeviceRateLimit(RateLimitKey.AttributeSet, RateLimitExtraKey.SET_ATTRIBUTES)
  @ApiOperation({
    summary: 'Save or update an attribute',
    description:
      'This endpoint allows users to save or update a device attribute. \
        The request body must contain the necessary details for saving the attribute.',
  })
  @ApiParam({
    name: 'deviceId',
    required: true,
    type: String,
    description: 'Device Id (e.g. 1, 2...).',
  })
  @ApiParam({
    name: 'scope',
    required: true,
    type: String,
    enum: AttributeScopeEnum,
    description: 'Device attribute scope',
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
    description: ExceptionMessages.MAX_FIELD_NUMBER,
    content: {
      'application/json': {
        example: {
          statusCode: 400,
          message: ExceptionMessages.MAX_FIELD_NUMBER,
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
    status: 502,
    description: ExceptionMessages.SAVE_ATTRIBUTE_FAILED,
    content: {
      'application/json': {
        example: { statusCode: 502, message: ExceptionMessages.SAVE_ATTRIBUTE_FAILED },
      },
    },
  })
  @HttpCode(HttpStatus.OK)
  @ApiResponse({
    status: 200,
    description: 'Attribute saved successfully',
    content: {
      'application/json': {
        examples: {
          saveExample: {
            value: {
              success: true,
            },
          },
        },
      },
    },
  })
  async pushAttribute(
    @CurrentUser() currentUser: CurrentUserDto,
    @Body() body: SaveAttributeDto,
    @Param() param: GetSetAttDto,
  ): Promise<{ success: boolean }> {
    const { deviceId, scope } = param;
    await this.attributeService.saveAttribute(deviceId, scope, body, currentUser);
    return { success: true };
  }

  @Get(':scope/devices/:deviceId')
  @DeviceRateLimit(RateLimitKey.AttributeGet, RateLimitExtraKey.GET_ATTRIBUTES)
  @ApiOperation({
    summary: 'Retrieve attributes by device and scope',
    description:
      'Fetches one or more attributes for a specific device \
        based on the provided scope. Optionally filter by key(s).',
  })
  @ApiParam({
    name: 'deviceId',
    required: true,
    type: String,
    description: 'Device Id (e.g. 1, 2...).',
  })
  @ApiParam({
    name: 'scope',
    required: true,
    type: String,
    enum: AttributeScopeEnum,
    description: 'Device attribute scope',
  })
  @ApiQuery({
    name: 'metricName',
    required: false,
    type: [String],
    description:
      "Attribute metricName(s) (e.g., 'status', or multiple values like 'status,name'). \
        Supports comma-separated metricNames in a single query parameter.",
    example: ['status', 'name'],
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
    description: 'Attributes retrieved successfully',
    content: {
      'application/json': {
        examples: {
          getExample: {
            value: {
              success: true,
              data: {
                status: {
                  value: 'ok',
                  timestamp: 1795443234066,
                },
              },
            },
          },
        },
      },
    },
  })
  async getAttribute(
    @CurrentUser() currentUser: CurrentUserDto,
    @Query() query: GetAttributeDto,
    @Param() param: GetSetAttDto,
  ): Promise<{ success: boolean; data: AttributeData }> {
    const { deviceId, scope } = param;
    const data = await this.attributeService.getAttribute(deviceId, query.metricName || [], scope, currentUser);
    return {
      success: true,
      data: data,
    };
  }

  @Delete(':scope/devices/:deviceId')
  @DeviceRateLimit(RateLimitKey.AttributeDelete)
  @ApiOperation({
    summary: 'Delete attributes by device and scope',
    description:
      'Deletes one or more attributes for a specific device based on the provided scope. \
        Optionally specify keys to delete only certain attributes.',
  })
  @ApiParam({
    name: 'deviceId',
    required: true,
    type: String,
    description: 'Device Id (e.g. 1, 2...).',
  })
  @ApiParam({
    name: 'scope',
    required: true,
    type: String,
    enum: AttributeScopeEnum,
    description: 'Device attribute scope',
  })
  @ApiQuery({
    name: 'metricName',
    required: false,
    type: [String],
    description:
      "Attribute metricName(s) (e.g., 'status', or multiple values like 'status,name'). \
        Supports comma-separated metricNames in a single query parameter.",
    example: ['status', 'name'],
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
    description: 'Attributes deleted successfully',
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
  async deleteAttribute(
    @CurrentUser() currentUser: CurrentUserDto,
    @Query() query: DeleteAttributeDto,
    @Param() param: GetSetAttDto,
  ): Promise<{ success: boolean }> {
    const { deviceId, scope } = param;
    const res = await this.attributeService.deleteAttribute(query, currentUser, deviceId, scope);
    return { success: res };
  }
}
