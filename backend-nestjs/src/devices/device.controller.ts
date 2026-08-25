import { RolesGuard } from "@/auth/guards/roles.guard";
import { Body, Controller, Delete, ForbiddenException, Get, Logger, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { ApiBearerAuth, ApiQuery, ApiTags } from "@nestjs/swagger";
import { DeviceService } from "./device.service";
import { CreateDeviceDto, updateDeviceDto } from "./device.dto";
import { CurrentUser } from "@/auth/decorators/current-user.decorator";
import { CurrentUserDto } from "@/users/user.dto";
import { Device } from "./entities/device.entity";
import { UserRoleEnum } from "@/users/user.data";


@ApiTags('3. devices')
@Controller('devices')
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class DeviceController {
    private logger = new Logger(DeviceController.name);

    constructor(
        private deviceService: DeviceService,
    ) {}

    @Post()
    async createDevice(
        @CurrentUser() currentUser: CurrentUserDto,
        @Body() body: CreateDeviceDto
    ): Promise<{ success: boolean, data: Device }> {
        const newDevice = await this.deviceService.createDevice(body.user_id || currentUser.id, body.name);
        return {
            success: true,
            data: newDevice,
        }
    }

    @Get()
    @ApiQuery({
        name: 'user_id',
        required: false,
        type: Number,
        description: "user ID (If not provided, the current user's ID will be used)",
    })
    async getDevice(
        @CurrentUser() currentUser: CurrentUserDto,
        @Query('user_id') userId?: number,
    ): Promise<{ success: boolean, data: Device[] }> {
        const res = await this.deviceService.getDeviceFromUserId(userId || currentUser.id);
        return {
            success: true,
            data: res,
        }
    }

    @Patch()
    async updateDevice(
        @CurrentUser() currentUser: CurrentUserDto,
        @Body() body: updateDeviceDto,
    ): Promise<{ success: boolean, data: Device }> {
        if (body.user_id !== currentUser.id && currentUser.role === UserRoleEnum.USER) {
            throw new ForbiddenException("Only users with the admin role have the permission to change a device's user_id.");
        }
        const updatedDevice = await this.deviceService.updateDevice(body);
        return {
            success: true,
            data: updatedDevice,
        }
    }

    @Delete(':id')
    async deleteDevice(
        @Param('id', ParseIntPipe) id: number,
    ): Promise<{ success: boolean }> {
        await this.deviceService.deleteDevice(id);
        return { success: true };
    }
}
