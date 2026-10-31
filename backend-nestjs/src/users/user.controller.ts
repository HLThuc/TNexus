import { CurrentUser } from '@/auth/decorators/current-user.decorator';
import { Roles } from '@/auth/decorators/roles.decorator';
import { SafeUser } from '@/auth/dto/auth.dto';
import { RolesGuard } from '@/auth/guards/roles.guard';
import { UserRateLimit } from '@/rate-limit/constants/rate-limit.data';
import { UserRateLimitGuard } from '@/rate-limit/guards/user-rate-limit.guard';
import { ApiV1Prefix } from '@/shared/configs/api-prefix.config';
import { CursorBasedPagiResponse, PaginationQueryDto, PaginationResponse } from '@/shared/dtos/pagination.dto';
import { NotEmptyPipe } from '@/shared/pipes/not-empty.pipe';
import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserRoleEnum } from './constants/user.data';
import { ChangePasswordDto, CreateUserDto, CurrentUserDto, RenameDto } from './dto/user.dto';
import { User } from './entities/user.entity';
import { UserService } from './user.service';

@ApiTags('2. users')
@Controller(`${ApiV1Prefix}/users`)
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), RolesGuard, UserRateLimitGuard)
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Post()
  @Roles(UserRoleEnum.SUPER_ADMIN, UserRoleEnum.ADMIN)
  @ApiOperation({
    summary: 'Create a new user',
    description: 'Creates a new user with the provided details. Requires SUPER_ADMIN or ADMIN role.',
  })
  @ApiResponse({
    status: 201,
    description: 'The user has been successfully created.',
    type: User,
    content: {
      'application/json': {
        examples: {
          userExample: {
            value: {
              id: 1,
              name: 'John Doe',
              email: 'john.doe@example.com',
              createdAt: '2023-01-01T00:00:00.000Z',
            },
          },
        },
      },
    },
  })
  async createUser(
    @Body() body: CreateUserDto,
    @CurrentUser() currentUser: CurrentUserDto,
  ): Promise<{ success: boolean; data: SafeUser }> {
    const newUser = await this.userService.createUser(body, currentUser);
    return {
      success: true,
      data: newUser,
    };
  }

  @Get('me')
  @UserRateLimit(10, 30)
  @ApiOperation({
    summary: 'Get current user info',
    description: 'Retrieves the information of the currently authenticated user.',
  })
  async getCurrentUserInfo(@CurrentUser() currentUser: CurrentUserDto): Promise<{ success: boolean; data: SafeUser }> {
    const userInfo = await this.userService.getUserInfo(currentUser.id);
    return {
      success: true,
      data: userInfo,
    };
  }

  @Get()
  @UserRateLimit(5, 30)
  @ApiOperation({
    summary: 'Get list of users',
    description: 'Retrieves a paginated list of users. Supports optional page and limit query parameters.',
  })
  @ApiQuery({
    name: 'page',
    required: false,
    type: Number,
    description: 'Page number (e.g. 1, 2...). Default: 1',
  })
  @ApiQuery({
    name: 'lastId',
    required: false,
    type: String,
    description: 'last item id (e.g. 1, 2...). Default: use page',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Number of items per page (e.g. 10, 20...). Default: 10',
  })
  async getUsers(
    @CurrentUser() currentUser: CurrentUserDto,
    @Query() pagi: PaginationQueryDto,
  ): Promise<{
    success: boolean;
    data: SafeUser[];
    pagination: PaginationResponse | CursorBasedPagiResponse;
  }> {
    const { page, limit, lastId } = pagi;
    const users = await this.userService.getUsers(currentUser, page, lastId, limit || 10);
    return {
      success: true,
      ...users,
    };
  }

  @Get(':id')
  @UserRateLimit(5, 30)
  @ApiOperation({
    summary: 'Get user info by ID',
    description: 'Retrieves the information of a specific user identified by the provided ID.',
  })
  @ApiResponse({ status: 200, description: 'Returns user information' })
  async getUserInfo(
    @Param('id', NotEmptyPipe) id: string,
    @CurrentUser() currentUser: CurrentUserDto,
  ): Promise<{ success: boolean; data: SafeUser }> {
    const userInfo = await this.userService.getUserInfo(id, currentUser);
    return {
      success: true,
      data: userInfo,
    };
  }

  @Patch(':id/rename')
  @UserRateLimit(1, 30)
  @ApiOperation({
    summary: 'Rename a user',
    description: 'Updates the name of an existing user identified by ID. Requires appropriate permissions.',
  })
  async renameUser(
    @Param('id', NotEmptyPipe) id: string,
    @Body() newName: RenameDto,
    @CurrentUser() currentUser: CurrentUserDto,
  ): Promise<{ success: boolean; data: SafeUser }> {
    const updatedUser = await this.userService.rename(id, newName.name, currentUser.role);
    return {
      success: true,
      data: updatedUser,
    };
  }

  @Delete(':id')
  @UserRateLimit(2, 30)
  @ApiOperation({
    summary: 'Delete a user',
    description: 'Deletes the user identified by ID. Requires appropriate permissions.',
  })
  async deleteUser(
    @Param('id', NotEmptyPipe) id: string,
    @CurrentUser() currentUser: CurrentUserDto,
  ): Promise<{ success: boolean }> {
    const res = await this.userService.deleteUser(id, currentUser.role);
    return {
      success: res,
    };
  }

  @Patch('change-password')
  @UserRateLimit(2, 30)
  @ApiOperation({
    summary: 'Change user password',
    description: "Changes the current authenticated user's password using old and new passwords.",
  })
  async changePassword(
    @CurrentUser() currentUser: CurrentUserDto,
    @Body() body: ChangePasswordDto,
  ): Promise<{ success: boolean }> {
    await this.userService.changePassword(currentUser.id, body.oldPassword, body.newPassword);
    return {
      success: true,
    };
  }
}
