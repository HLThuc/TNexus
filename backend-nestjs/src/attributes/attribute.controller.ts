import { RolesGuard } from "@/auth/guards/roles.guard";
import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { ApiBearerAuth, ApiOperation, ApiParam, ApiQuery, ApiTags } from "@nestjs/swagger";
import { DeleteAttributeDto, GetAttributeDto, SaveAttributeDto } from "./attribute.dto";
import { CurrentUserDto } from "@/users/user.dto";
import { CurrentUser } from "@/auth/decorators/current-user.decorator";
import { AttributeService } from "./attribute.service";
import { AttributeData, AttributeScopeEnum } from "./attribute.data";

@ApiTags('5. attributes')
@Controller('attributes')
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class AttributeController {
    constructor(
        private attributeService: AttributeService,
    ) {}

    @Post()
    @ApiOperation({
        summary: 'Save or update an attribute',
        description: 'This endpoint allows users to save or update a device attribute. \
        The request body must contain the necessary details for saving the attribute.',
    })
    async pushAttribute(
        @CurrentUser() currentUser: CurrentUserDto,
        @Body() body: SaveAttributeDto,
    ): Promise<{ success: boolean }> {
        await this.attributeService.saveAttribute(body, currentUser);
        return { success: true };
    }

    @Get(':deviceId')
    @ApiOperation({
        summary: 'Retrieve attributes by device and scope',
        description: 'Fetches one or more attributes for a specific device \
        based on the provided scope. Optionally filter by key(s).',
    })
    @ApiParam({
        name: 'deviceId',
        required: true,
        type: String,
        description: "Device Id (e.g. 1, 2...).",
    })
    @ApiQuery({
        name: 'scope',
        required: true,
        type: String,
        enum: AttributeScopeEnum,
        description: "Attribute scope.",
    })
    @ApiQuery({
        name: 'key',
        required: false,
        type: [String],
        description: "Attribute Key(s) (e.g., 'status', or multiple values like 'status,name'). \
        Supports comma-separated keys in a single query parameter.",
        example: ['status', 'name'],
    })
    async getAttribute(
        @CurrentUser() currentUser: CurrentUserDto,
        @Query() query: GetAttributeDto,
        @Param('deviceId') deviceId: string,
    ): Promise<{ success: boolean, data: AttributeData }> {
        const data = await this.attributeService.getAttribute(query, currentUser, deviceId);
        return {
            success: true,
            data: data,
        };
    }

    @Delete(':deviceId')
    @ApiOperation({
        summary: 'Delete attributes by device and scope',
        description: 'Deletes one or more attributes for a specific device based on the provided scope. \
        Optionally specify keys to delete only certain attributes.',
    })
    @ApiParam({
        name: 'deviceId',
        required: true,
        type: String,
        description: "Device Id (e.g. 1, 2...).",
    })
    @ApiQuery({
        name: 'scope',
        required: true,
        type: String,
        enum: AttributeScopeEnum,
        description: "Attribute scope.",
    })
    @ApiQuery({
        name: 'key',
        required: false,
        type: [String],
        description: "Attribute Key(s) (e.g., 'status', or multiple values like 'status,name'). \
        Supports comma-separated keys in a single query parameter.",
        example: ['status', 'name'],
    })
    async deleteAttribute(
        @CurrentUser() currentUser: CurrentUserDto,
        @Query() query: DeleteAttributeDto,
        @Param('deviceId') deviceId: string,
    ): Promise<{ success: boolean }> {
        const res = await this.attributeService.deleteAttribute(query, currentUser, deviceId);
        return { success: res };
    }
}
