import { RolesGuard } from "@/auth/guards/roles.guard";
import { Body, Controller, Delete, ForbiddenException, Get, Logger, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import { DeviceService } from "./device.service";
import { CreateDeviceDto, UpdateDeviceDto } from "./device.dto";
import { CurrentUser } from "@/auth/decorators/current-user.decorator";
import { CurrentUserDto } from "@/users/user.dto";
import { Device } from "./entities/device.entity";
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
        const newDevice = await this.deviceService.createDevice(body, currentUser);
        return {
            success: true,
            data: newDevice,
        };
    }

    @Get()
    @ApiOperation({
        summary: "Retrieve devices",
        description: "Fetches a list of devices for the specified user or current user if no user ID is provided. Supports pagination."
    })
    @ApiQuery({
        name: 'userId',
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
        @Query('userId') userId?: string,
        @Query('page') page?: number,
        @Query('limit') limit?: number,
    ): Promise<{ success: boolean, data: Device[], pagination: PaginationResponse }> {
        const res = await this.deviceService.getDeviceFromUserId(
            userId,
            currentUser,
            page || 1,
            limit || 10,
        );
        return {
            success: true,
            ...res,
        };
    }

    @Get(':id')
    async getDeviceById(
        @CurrentUser() currentUser: CurrentUserDto,
        @Param('id') id: string,
    ): Promise<{ success: boolean, data: Device }> {
        const device = await this.deviceService.getDeviceById(id, currentUser);
        return {
            success: true,
            data: device,
        }
    }

    @Patch(':id')
    @ApiOperation({
        summary: "Update a device",
        description: "Updates an existing device. If the current user is not admin, they can only update their own devices."
    })
    async updateDevice(
        @CurrentUser() currentUser: CurrentUserDto,
        @Body() body: UpdateDeviceDto,
        @Param('id') id: string,
    ): Promise<{ success: boolean, data: Device }> {
        const updatedDevice = await this.deviceService.updateDevice(id, body, currentUser);
        return {
            success: true,
            data: updatedDevice,
        };
    }

    @Delete(':id')
    @ApiOperation({
        summary: "Delete a device",
        description: "Deletes the specified device by ID."
    })
    async deleteDevice(
        @CurrentUser() currentUser: CurrentUserDto,
        @Param('id', ParseIntPipe) id: string,
    ): Promise<{ success: boolean }> {
        await this.deviceService.deleteDevice(currentUser, id);
        return { success: true };
    }
}
