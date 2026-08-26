import { RolesGuard } from "@/auth/guards/roles.guard";
import { Body, Controller, Delete, ForbiddenException, Get, Logger, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import { DeviceService } from "./device.service";
import { CreateDeviceDto, UpdateDeviceDto } from "./device.dto";
import { CurrentUser } from "@/auth/decorators/current-user.decorator";
import { CurrentUserDto } from "@/users/user.dto";
import { Device } from "./entities/device.entity";
import { UserRoleEnum } from "@/users/user.data";
import { PaginationResponse } from "@/shared/dtos/pagination-response.dto";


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
    @ApiOperation({
        summary: "Create a new device",
        description: "Creates a new device for the specified user or current user if no user ID is provided."
    })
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
    @ApiOperation({
        summary: "Retrieve devices",
        description: "Fetches a list of devices for the specified user or current user if no user ID is provided. Supports pagination."
    })
    @ApiQuery({
        name: 'user_id',
        required: false,
        type: Number,
        description: "user ID (If not provided, the current user's ID will be used)",
    })
    @ApiQuery({
        name: 'page',
        required: false,
        type: Number,
        description: "Page number (e.g. 1, 2...). Default: 1",
    })
    @ApiQuery({
        name: 'limit',
        required: false,
        type: Number,
        description: "Number of items per page (e.g. 10, 20...). Default: 10",
    })
    async getDevice(
        @CurrentUser() currentUser: CurrentUserDto,
        @Query('user_id') userId?: number,
        @Query('page') page?: number,
        @Query('limit') limit?: number,
    ): Promise<{ success: boolean, data: Device[], pagination: PaginationResponse }> {
        const res = await this.deviceService.getDeviceFromUserId(
            userId || currentUser.id,
            page || 1,
            limit || 10,
        );
        return {
            success: true,
            ...res,
        }
    }

    @Patch()
    @ApiOperation({
        summary: "Update a device",
        description: "Updates an existing device. If the current user is not admin, they can only update their own devices."
    })
    async updateDevice(
        @CurrentUser() currentUser: CurrentUserDto,
        @Body() body: UpdateDeviceDto,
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
    @ApiOperation({
        summary: "Delete a device",
        description: "Deletes the specified device by ID."
    })
    async deleteDevice(
        @Param('id', ParseIntPipe) id: number,
    ): Promise<{ success: boolean }> {
        await this.deviceService.deleteDevice(id);
        return { success: true };
    }
}
