import { CurrentUser } from '@/auth/decorators/current-user.decorator';
import { DeviceRateLimit, UserRateLimit } from '@/rate-limit/constants/rate-limit.data';
import { DeviceRateLimitGuard } from '@/rate-limit/guards/device-rate-limit.guard';
import { UserRateLimitGuard } from '@/rate-limit/guards/user-rate-limit.guard';
import { ApiV1Prefix } from '@/shared/configs/api-prefix.config';
import { PaginationQueryDto, PaginationResponse } from '@/shared/dtos/pagination.dto';
import { NotEmptyPipe } from '@/shared/pipes/not-empty.pipe';
import { CurrentUserDto } from '@/users/dto/user.dto';
import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { rpcRequestDto } from './dto/rpc.dto';
import { RpcPersistent } from './entities/rpc-persistent.entity';
import { RpcService } from './rpc.service';

@ApiTags('7. rpc')
@Controller(`${ApiV1Prefix}/rpc`)
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), UserRateLimitGuard, DeviceRateLimitGuard)
export class RpcController {
  constructor(private readonly rpcService: RpcService) {}

  @Post('oneway/devices/:deviceId')
  @UserRateLimit(20, 10)
  @DeviceRateLimit(10, 10)
  @ApiOperation({
    summary: 'Send an RPC one-way request to a device',
    description:
      'This endpoint allows authorized users to send a remote procedure call (RPC) request to a specific \
      device. The request is queued for execution and returns the ID of the persistent RPC entry.',
  })
  async sendRpcRequest(
    @Body() body: rpcRequestDto,
    @Param('deviceId', NotEmptyPipe) deviceId: string,
    @CurrentUser() currentUser: CurrentUserDto,
  ): Promise<{ success: boolean; data: unknown; message?: string }> {
    const result = await this.rpcService.sendRpcOnewayRequest(deviceId, body, currentUser);
    if (result) {
      return { success: true, data: { rpcPersistentId: result }, message: 'rpc persisten request has been queued' };
    }
    return { success: true, data: result };
  }

  @Post('twoway/devices/:deviceId')
  @UserRateLimit(20, 10)
  @DeviceRateLimit(10, 10)
  @ApiOperation({
    summary: 'Send an RPC two-way request to a device',
    description:
      'This endpoint allows authorized users to send a remote procedure call (RPC) request to a specific \
      device. The request is queued for execution and returns the ID of the persistent RPC entry.',
  })
  async sendTwowayRpcRequest(
    @Body() body: rpcRequestDto,
    @Param('deviceId', NotEmptyPipe) deviceId: string,
    @CurrentUser() currentUser: CurrentUserDto,
  ): Promise<{ success: boolean; data: unknown; message?: string }> {
    const result = await this.rpcService.sendRpcTwowayRequest(deviceId, body, currentUser);
    if (result.id) {
      return { success: true, data: { rpcPersistentId: result }, message: 'rpc persisten request has been queued' };
    } else {
      return { success: true, data: result };
    }
  }

  @Get('persistent/devices/:deviceId')
  @UserRateLimit(20, 10)
  @DeviceRateLimit(10, 10)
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
  async getRpcPersistentByDeviceId(
    @Param('deviceId', NotEmptyPipe) deviceId: string,
    @Query() pagi: PaginationQueryDto,
  ): Promise<{ success: boolean; data: RpcPersistent[]; pagination: PaginationResponse }> {
    const { page, limit } = pagi;
    const { data, pagination } = await this.rpcService.getRpcPersistentByDeviceId(deviceId, page || 1, limit || 20);
    return { success: true, data, pagination };
  }

  @Get('persistent/:persistentId')
  @UserRateLimit(10, 30)
  @ApiOperation({
    summary: 'Retrieve a specific persistent RPC request by ID',
    description: 'Retrieves detailed information about a single persistent RPC request identified by its unique ID.',
  })
  async getRpcPersistentById(
    @Param('persistentId', NotEmptyPipe) id: string,
  ): Promise<{ success: boolean; data: RpcPersistent }> {
    const data = await this.rpcService.getRpcPersistentById(id);
    return { success: true, data };
  }

  @Delete('persistent/:persistentId')
  @UserRateLimit(10, 30)
  @ApiOperation({
    summary: 'Delete a persistent RPC request by ID',
    description:
      'Deletes a specific persistent RPC request identified by its unique ID. Returns a success status indicating \
      whether the deletion was successful.',
  })
  async deleteRpcPersistent(@Param('persistentId', NotEmptyPipe) persistentId: string): Promise<{ success: boolean }> {
    const success = await this.rpcService.deleteRpcPersistent(persistentId);
    return { success };
  }
}
