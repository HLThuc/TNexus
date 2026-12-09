import { JwtPayload } from '@/auth/constants/auth.data';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { UserRoleEnum } from '@/users/constants/user.data';
import { CanActivate, ExecutionContext, Injectable, NotFoundException } from '@nestjs/common';
import { Request } from 'express';
import { DeviceService } from '../device.service';

/**
 * Guard to verify if the user owns the requested device.
 * This guard ensures that only authorized users can access device resources,
 * and also allows super admin and admin roles to bypass ownership checks.
 * Since ownership checks for the admin role have been bypass, you should implement authorization checks for this role yourself.
 */
@Injectable()
export class DeviceOwnerShipGuard implements CanActivate {
  constructor(private readonly deviceService: DeviceService) {}

  /**
   * Validates if the current user owns the requested device.
   * @param ctx The execution context containing request information
   * @returns A promise that resolves to true if access is granted, false otherwise
   */
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request>();
    const deviceId: string | string[] = req.params?.deviceId;
    const user = req.user as JwtPayload;

    // Validate device ID and user existence
    if (!deviceId || !user || typeof deviceId !== 'string' || !/^\d+$/.test(deviceId)) {
      throw new NotFoundException(ExceptionMessages.DEVICE_NOT_FOUND);
    }

    // Allow super admin and admin roles to bypass ownership check
    if (user.role === UserRoleEnum.SUPER_ADMIN || user.role === UserRoleEnum.ADMIN) {
      return true;
    }

    // Check if the user owns the device
    const isValid = await this.deviceService.isDeviceOwner(deviceId, user);
    if (!isValid) {
      throw new NotFoundException(ExceptionMessages.DEVICE_NOT_FOUND);
    }

    return true;
  }
}
