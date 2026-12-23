import { CurrentUser } from '@/auth/decorators/current-user.decorator';
import { RateLimitKey } from '@/rate-limit/constants/rate-limit-key';
import { DeviceRateLimit, UserRateLimit } from '@/rate-limit/constants/rate-limit.data';
import { DeviceRateLimitGuard } from '@/rate-limit/guards/device-rate-limit.guard';
import { UserRateLimitGuard } from '@/rate-limit/guards/user-rate-limit.guard';
import { ApiV1Prefix } from '@/shared/configs/api-prefix.config';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { DeviceIdDto } from '@/shared/dto/common.dto';
import { PaginationQueryDto, PaginationResponse } from '@/shared/dto/pagination.dto';
import { NotEmptyPipe } from '@/shared/pipes/not-empty.pipe';
import { CurrentUserDto } from '@/users/dto/user.dto';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { RpcRequestDto } from './dto/rpc.dto';
import { RpcPersistent } from './entities/rpc-persistent.entity';
import { RpcService } from './rpc.service';

@ApiTags('7. rpc')
@Controller(`${ApiV1Prefix}/rpc`)
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), UserRateLimitGuard, DeviceRateLimitGuard)
export class RpcController {
  constructor(private readonly rpcService: RpcService) {}

  @Post('oneway/devices/:deviceId')
  @ApiParam({
    name: 'deviceId',
    required: true,
    type: String,
    description: 'Device Id (e.g. 1, 2...).',
  })
  @UserRateLimit(RateLimitKey.RpcOneway)
  @DeviceRateLimit(RateLimitKey.RpcOneway)
  @ApiOperation({
    summary: 'Send an RPC one-way request to a device',
    description:
      'This endpoint allows authorized users to send a remote procedure call (RPC) request to a specific \
      device. The request is queued for execution and returns the ID of the persistent RPC entry.',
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
    description: ExceptionMessages.DEVICE_COMMAND_QUEUE_FULL,
    content: {
      'application/json': {
        example: { statusCode: 400, message: ExceptionMessages.DEVICE_COMMAND_QUEUE_FULL },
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
    description: 'The RPC one-way request has been queued successfully',
    content: {
      'application/json': {
        examples: {
          persistentSuccessExample: {
            value: {
              success: true,
              data: {
                rpcPersistentId: 'f4f4af56-9acb-4588-8957-aa4465329cf8',
              },
              message: 'rpc persisten request has been queued',
            },
          },
          nonPersistentSucessExample: {
            value: {
              success: true,
            },
          },
        },
      },
    },
  })
  @HttpCode(HttpStatus.OK)
  async sendRpcRequest(
    @Body() body: RpcRequestDto,
    @Param() param: DeviceIdDto,
    @CurrentUser() currentUser: CurrentUserDto,
  ): Promise<{ success: boolean; data: unknown; message?: string }> {
    const result = await this.rpcService.sendRpcOnewayRequest(param.deviceId, body, currentUser);
    if (result) {
      return { success: true, data: { rpcPersistentId: result }, message: 'rpc persisten request has been queued' };
    }
    return { success: true, data: result };
  }

  @Post('twoway/devices/:deviceId')
  @ApiParam({
    name: 'deviceId',
    required: true,
    type: String,
    description: 'Device Id (e.g. 1, 2...).',
  })
  @UserRateLimit(RateLimitKey.RpcTwoway)
  @DeviceRateLimit(RateLimitKey.RpcTwoway)
  @ApiOperation({
    summary: 'Send an RPC two-way request to a device',
    description:
      'This endpoint allows authorized users to send a remote procedure call (RPC) request to a specific \
      device. The request is queued for execution and returns the ID of the persistent RPC entry.',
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
    description: ExceptionMessages.DEVICE_COMMAND_QUEUE_FULL,
    content: {
      'application/json': {
        example: { statusCode: 400, message: ExceptionMessages.DEVICE_COMMAND_QUEUE_FULL },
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
    status: 408,
    description: 'Request Timeout',
    content: {
      'application/json': {
        example: { statusCode: 408, message: 'Request Timeout' },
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
    description: 'The RPC two-way request has been queued successfully',
    content: {
      'application/json': {
        examples: {
          persistentSuccessExample: {
            value: {
              success: true,
              data: {
                rpcPersistentId: 'f4f4af56-9acb-4588-8957-aa4465329cf8',
              },
              message: 'rpc persisten request has been queued',
            },
          },
          nonPersistentSucessExample: {
            value: {
              success: true,
              data: { data_response: 'device' },
            },
          },
        },
      },
    },
  })
  @HttpCode(HttpStatus.OK)
  async sendTwowayRpcRequest(
    @Body() body: RpcRequestDto,
    @Param() param: DeviceIdDto,
    @CurrentUser() currentUser: CurrentUserDto,
  ): Promise<{ success: boolean; data?: unknown; message?: string }> {
    const result = await this.rpcService.sendRpcTwowayRequest(param.deviceId, body, currentUser);
    if (result.id) {
      return { success: true, data: { rpcPersistentId: result.id }, message: 'rpc persisten request has been queued' };
    } else if (result.data) {
      return { success: true, data: result.data };
    }
    return { success: false };
  }

  @Get('persistent/devices/:deviceId')
  @ApiParam({
    name: 'deviceId',
    required: true,
    type: String,
    description: 'Device Id (e.g. 1, 2...).',
  })
  @UserRateLimit(RateLimitKey.RpcPersistentList)
  @DeviceRateLimit(RateLimitKey.RpcPersistentList)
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
    description: 'Number of items per page (e.g. 10, 20...). Default: 20',
  })
  @ApiOperation({
    summary: 'Retrieve persistent RPC requests for a device with pagination',
    description:
      'Fetches all persistent RPC requests associated with a specific device, paginated by page and limit parameters. \
      Returns the list of requests along with pagination metadata.',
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
    description: 'The persistent RPC requests retrieved successfully',
    content: {
      'application/json': {
        examples: {
          successExample: {
            value: {
              success: true,
              data: [
                {
                  id: 'ca7f8721-9a9f-49f6-bc71-c943b1729a1b',
                  deviceId: '1',
                  status: 'SUCCESSFUL',
                  isTwoWay: true,
                  expiresAt: '2026-11-02T14:26:16.799Z',
                  timeout: 5,
                  request: {
                    status: 'ok',
                  },
                  response: {
                    result: {
                      deviceTime: 1793629571.8881671,
                      relayState: true,
                    },
                    status: 'SUCCESS',
                    executedMethod: null,
                  },
                  createdAt: '2026-11-02T14:26:11.843Z',
                  updatedAt: '2026-11-02T14:26:13.901Z',
                },
              ],
              pagination: {
                page: 1,
                limit: 20,
                totalItem: 1,
                totalPage: 1,
                canNext: false,
                canPrev: false,
              },
            },
          },
        },
      },
    },
  })
  async getRpcPersistentByDeviceId(
    @Param() param: DeviceIdDto,
    @Query() pagi: PaginationQueryDto,
  ): Promise<{ success: boolean; data: RpcPersistent[]; pagination: PaginationResponse }> {
    const { page, limit } = pagi;
    const { data, pagination } = await this.rpcService.getRpcPersistentByDeviceId(
      param.deviceId,
      page || 1,
      limit || 20,
    );
    return { success: true, data, pagination };
  }

  @Get('persistent/:persistentId')
  @UserRateLimit(RateLimitKey.RpcPersistentGetById)
  @ApiOperation({
    summary: 'Retrieve a specific persistent RPC request by ID',
    description: 'Retrieves detailed information about a single persistent RPC request identified by its unique ID.',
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
    description: ExceptionMessages.RPC_PERSISTENT_ID_NOT_AVAILABLE,
    content: {
      'application/json': {
        example: { statusCode: 404, message: ExceptionMessages.RPC_PERSISTENT_ID_NOT_AVAILABLE },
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
    description: 'The persistent RPC request retrieved successfully',
    content: {
      'application/json': {
        examples: {
          successExample: {
            value: {
              success: true,
              data: {
                id: 'f8805834-4364-49f7-a4ee-b8245beb9fd2',
                deviceId: '1',
                status: 'EXPIRED',
                isTwoWay: true,
                expiresAt: '2026-10-14T04:44:26.722Z',
                timeout: 500,
                request: {
                  status: 'ok',
                },
                response: null,
                createdAt: '2026-10-14T04:36:06.768Z',
                updatedAt: null,
              },
            },
          },
        },
      },
    },
  })
  async getRpcPersistentById(
    @Param('persistentId', NotEmptyPipe, ParseUUIDPipe) id: string,
  ): Promise<{ success: boolean; data: RpcPersistent }> {
    const data = await this.rpcService.getRpcPersistentById(id);
    return { success: true, data };
  }

  @Delete('persistent/:persistentId')
  @UserRateLimit(RateLimitKey.RpcPersistentDelete)
  @ApiOperation({
    summary: 'Delete a persistent RPC request by ID',
    description:
      'Deletes a specific persistent RPC request identified by its unique ID. Returns a success status indicating \
      whether the deletion was successful.',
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
    description: 'The persistent RPC request deleted successfully',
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
  @ApiResponse({
    status: 404,
    description: 'Failed to delete the persistent RPC request',
    content: {
      'application/json': {
        examples: {
          failedExample: {
            value: {
              success: false,
            },
          },
        },
      },
    },
  })
  async deleteRpcPersistent(
    @Param('persistentId', NotEmptyPipe, ParseUUIDPipe) persistentId: string,
  ): Promise<{ success: boolean }> {
    const success = await this.rpcService.deleteRpcPersistent(persistentId);
    return { success };
  }
}
