import { CurrentUser } from '@/auth/decorators/current-user.decorator';
import { RolesGuard } from '@/auth/guards/roles.guard';
import { CurrentUserDto } from '@/users/dto/user.dto';
import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth } from '@nestjs/swagger';
import { rpcRequestDto } from './dto/rpc.dto';
import { RpcService } from './rpc.service';

@Controller('rpc')
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class RpcController {
  constructor(private readonly rpcService: RpcService) {}

  @Post(':deviceId/request')
  async sendRpcRequest(
    @Body() body: rpcRequestDto,
    @Param('deviceId') deviceId: string,
    @CurrentUser() currentUser: CurrentUserDto,
  ): Promise<{ success: boolean; data: unknown; message?: string }> {
    const result = await this.rpcService.sendRpcRequest(deviceId, body, currentUser);
    if (result) {
      return { success: true, data: { rpcPersistentId: result }, message: 'rpc persisten request has been queued' };
    }
    return { success: true, data: result };
  }
}
