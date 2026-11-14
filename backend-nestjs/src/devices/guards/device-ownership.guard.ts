import { JwtPayload } from '@/auth/constants/auth.data';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { UserRoleEnum } from '@/users/constants/user.data';
import { CanActivate, ExecutionContext, Injectable, NotFoundException } from '@nestjs/common';
import { Request } from 'express';
import { DeviceService } from '../device.service';

@Injectable()
export class DeviceOwnerShipGuard implements CanActivate {
  constructor(private readonly deviceService: DeviceService) {}
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request>();
    const deviceId: string | string[] = req.params?.deviceId;
    const user = req.user as JwtPayload;
    if (!deviceId || !user || typeof deviceId !== 'string' || !/^\d+$/.test(deviceId)) {
      throw new NotFoundException(ExceptionMessages.DEVICE_NOT_FOUND);
    }
    if (user.role === UserRoleEnum.SUPER_ADMIN || user.role === UserRoleEnum.ADMIN) return true;
    const isValid = await this.deviceService.isDeviceOwner(deviceId, user);
    if (!isValid) throw new NotFoundException(ExceptionMessages.DEVICE_NOT_FOUND);
    return true;
  }
}
