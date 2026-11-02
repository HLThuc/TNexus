import { CurrentUser } from '@/auth/decorators/current-user.decorator';
import { DeviceRateLimit, UserRateLimit } from '@/rate-limit/constants/rate-limit.data';
import { DeviceRateLimitGuard } from '@/rate-limit/guards/device-rate-limit.guard';
import { UserRateLimitGuard } from '@/rate-limit/guards/user-rate-limit.guard';
import { ApiV1Prefix } from '@/shared/configs/api-prefix.config';
import { NotEmptyPipe } from '@/shared/pipes/not-empty.pipe';
import { CurrentUserDto } from '@/users/dto/user.dto';
import { Body, Controller, Delete, Get, Param, ParseEnumPipe, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AttributeService } from './attribute.service';
import { AttributeData, AttributeScopeEnum } from './constants/attribute.data';
import { DeleteAttributeDto, GetAttributeDto, SaveAttributeDto } from './dto/attribute.dto';

@ApiTags('5. attributes')
@Controller(`${ApiV1Prefix}/attributes`)
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), UserRateLimitGuard, DeviceRateLimitGuard)
export class AttributeController {
  constructor(private readonly attributeService: AttributeService) {}

  @Post(':scope/devices/:deviceId')
  @UserRateLimit(10, 10)
  @DeviceRateLimit(5, 10)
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
    @Param('deviceId', NotEmptyPipe) deviceId: string,
    @Param('scope', new ParseEnumPipe(AttributeScopeEnum)) scope: AttributeScopeEnum,
  ): Promise<{ success: boolean }> {
    await this.attributeService.saveAttribute(deviceId, scope, body, currentUser);
    return { success: true };
  }

  @Get(':scope/devices/:deviceId')
  @UserRateLimit(20, 10)
  @DeviceRateLimit(10, 10)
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
                  createdAt: '2026-10-02T11:32:58.570Z',
                  updatedAt: '2026-10-31T10:31:00.302Z',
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
    @Param('deviceId', NotEmptyPipe) deviceId: string,
    @Param('scope', new ParseEnumPipe(AttributeScopeEnum)) scope: AttributeScopeEnum,
  ): Promise<{ success: boolean; data: AttributeData }> {
    const data = await this.attributeService.getAttribute(deviceId, query.metricName || [], scope, currentUser);
    return {
      success: true,
      data: data,
    };
  }

  @Delete(':scope/devices/:deviceId')
  @UserRateLimit(20, 10)
  @DeviceRateLimit(10, 10)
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
    @Param('deviceId', NotEmptyPipe) deviceId: string,
    @Param('scope', new ParseEnumPipe(AttributeScopeEnum)) scope: AttributeScopeEnum,
  ): Promise<{ success: boolean }> {
    const res = await this.attributeService.deleteAttribute(query, currentUser, deviceId, scope);
    return { success: res };
  }
}
