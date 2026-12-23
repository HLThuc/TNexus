import { CurrentUser } from '@/auth/decorators/current-user.decorator';
import { RateLimitKey } from '@/rate-limit/constants/rate-limit-key';
import { DeviceRateLimit, RateLimitExtraKey } from '@/rate-limit/constants/rate-limit.data';
import { DeviceRateLimitGuard } from '@/rate-limit/guards/device-rate-limit.guard';
import { ApiV1Prefix } from '@/shared/configs/api-prefix.config';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { OrderByEnum } from '@/shared/data/common.enum';
import { DeviceIdDto } from '@/shared/dto/common.dto';
import { CurrentUserDto } from '@/users/dto/user.dto';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { TelemetryHistorySingleData, TelemetryLatestData } from './constants/telemetry.data';
import { DeleteTelemetryDto, GetTelemetryDto, GetTelemetryHistoryDto, SaveTelemetryDto } from './dto/telemetry.dto';
import { TelemetryService } from './telemetry.service';

@ApiTags('4. telemetry')
@Controller(`${ApiV1Prefix}/telemetry`)
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), DeviceRateLimitGuard)
export class TelemetryController {
  constructor(private readonly telemetryService: TelemetryService) {}

  @Post('devices/:deviceId')
  @DeviceRateLimit(RateLimitKey.TelemetrySave, RateLimitExtraKey.SET_TELEMETRY)
  @ApiOperation({
    summary: 'Insert new telemetry data',
    description: 'Saves new telemetry data for a specific device associated with the authenticated user.',
  })
  @ApiParam({
    name: 'deviceId',
    required: true,
    type: String,
    description: 'Device Id (e.g. 1, 2...).',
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
    description: ExceptionMessages.MAX_FIELD_NUMBER_EXCEEDED,
    content: {
      'application/json': {
        example: { statusCode: 400, message: ExceptionMessages.MAX_FIELD_NUMBER_EXCEEDED },
      },
    },
  })
  @ApiResponse({
    status: 403,
    description: ExceptionMessages.DATA_INPUT_MUST_BE_OBJECT,
    content: {
      'application/json': {
        example: { statusCode: 403, message: ExceptionMessages.DATA_INPUT_MUST_BE_OBJECT },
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
    status: 202,
    description: 'Success response',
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
  @HttpCode(HttpStatus.ACCEPTED)
  async saveData(
    @CurrentUser() currentUser: CurrentUserDto,
    @Body() body: SaveTelemetryDto,
    @Param() param: DeviceIdDto,
  ): Promise<{ success: boolean }> {
    await this.telemetryService.saveData(param.deviceId, body, currentUser);
    return { success: true };
  }

  @Get('devices/:deviceId/history')
  @DeviceRateLimit(RateLimitKey.TelemetryHistory)
  @ApiOperation({
    summary: 'Get telemetry history for a device',
    description:
      'Retrieves telemetry values for the specified device and time range. Optionally filter by metric name, result limit, and sort order.',
  })
  @ApiParam({
    name: 'deviceId',
    required: true,
    type: String,
    description: 'Device Id (e.g. 1, 2...).',
  })
  @ApiQuery({
    name: 'metricName',
    required: false,
    type: [String],
    description:
      "Telemetry metricName(s) (e.g., 'temperature', or multiple values like 'temp,humidity'). Supports comma-separated metricNames in a single query parameter.",
    example: ['temperature', 'humidity'],
  })
  @ApiQuery({
    name: 'startTs',
    required: true,
    type: Number,
    description: 'start timestamp (e.g. 1788245077000).',
  })
  @ApiQuery({
    name: 'endTs',
    required: true,
    type: Number,
    description: 'end timestamp (e.g. 1788245090000).',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'data limit (e.g. 500).',
  })
  @ApiQuery({
    name: 'orderBy',
    required: false,
    type: String,
    enum: OrderByEnum,
    description: 'order (e.g. ASC, DEC).',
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
    status: 403,
    description: ExceptionMessages.END_TS_MUST_GREATER,
    content: {
      'application/json': {
        example: { statusCode: 403, message: ExceptionMessages.END_TS_MUST_GREATER },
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
    description: 'Success response with telemetry history data',
    content: {
      'application/json': {
        examples: {
          successExample: {
            value: {
              success: true,
              data: {
                key1: [
                  {
                    timestamp: 1793239278690,
                    value: 27,
                  },
                  {
                    timestamp: 1793242964574,
                    value: 27,
                  },
                ],
                temperature: [
                  {
                    timestamp: 1793441649177,
                    value: 27,
                  },
                ],
              },
            },
          },
        },
      },
    },
  })
  async getData(
    @CurrentUser() currentUser: CurrentUserDto,
    @Query() query: GetTelemetryHistoryDto,
    @Param() param: DeviceIdDto,
  ): Promise<{
    success: boolean;
    data: Record<string, TelemetryHistorySingleData[]>;
  }> {
    const res = await this.telemetryService.getTelemetryHistory(currentUser, query, param.deviceId);
    return {
      success: true,
      data: res,
    };
  }

  @Get('devices/:deviceId/latest')
  @DeviceRateLimit(RateLimitKey.TelemetryLatest, RateLimitExtraKey.GET_TELEMETRY)
  @ApiOperation({
    summary: 'Get latest telemetry data',
    description: 'Retrieves the most recent telemetry data for the authenticated user.',
  })
  @ApiParam({
    name: 'deviceId',
    required: true,
    type: String,
    description: 'Device Id (e.g. 1, 2...).',
  })
  @ApiQuery({
    name: 'metricName',
    required: false,
    type: [String],
    description:
      "Telemetry metricName(s) (e.g., 'temperature', or multiple values like 'temp,humidity'). Supports comma-separated metricNames in a single query parameter.",
    example: ['temperature', 'humidity'],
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
    description: 'Success response with latest telemetry data',
    content: {
      'application/json': {
        examples: {
          successExample: {
            value: {
              success: true,
              data: {
                key1: {
                  timestamp: 1793242964574,
                  value: 27,
                },
                temperature: {
                  timestamp: 1793441649177,
                  value: 27,
                },
              },
            },
          },
        },
      },
    },
  })
  async getlatestData(
    @CurrentUser() currentUser: CurrentUserDto,
    @Query() query: GetTelemetryDto,
    @Param() param: DeviceIdDto,
  ): Promise<{ success: boolean; data: TelemetryLatestData }> {
    const res = await this.telemetryService.getLatestTelemetryData(param.deviceId, query.metricName || [], currentUser);
    return {
      success: true,
      data: res,
    };
  }

  @Delete('devices/:deviceId')
  @DeviceRateLimit(RateLimitKey.TelemetryDelete)
  @ApiOperation({
    summary: 'Delete telemetry data',
    description: 'Deletes telemetry data for a specific device and key associated with the authenticated user.',
  })
  @ApiParam({
    name: 'deviceId',
    required: true,
    type: String,
    description: 'Device Id (e.g. 1, 2...).',
  })
  @ApiQuery({
    name: 'metricName',
    required: true,
    type: [String],
    description:
      "Telemetry metricName(s) to delete (e.g., 'temperature', or multiple values like 'temp,humidity'). Supports comma-separated metricNames in a single query parameter.",
    example: ['temperature'],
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
    description: 'Success response',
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
  async deleteTelemetryData(
    @CurrentUser() currentUser: CurrentUserDto,
    @Query() query: DeleteTelemetryDto,
    @Param() param: DeviceIdDto,
  ): Promise<{ success: boolean }> {
    const res = await this.telemetryService.deleteTelemetryData(currentUser, param.deviceId, query.metricName);
    return { success: res };
  }
}
