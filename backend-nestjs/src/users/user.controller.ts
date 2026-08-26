import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiResponse, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { User } from './entities/user.entity';
import { UserService } from './user.service';
import { AuthGuard } from '@nestjs/passport';
import { RolesGuard } from '@/auth/guards/roles.guard';
import { Roles } from '@/auth/decorators/roles.decorator';
import { UserRoleEnum } from './user.data';
import { ChangePasswordDto, CreateUserDto, CurrentUserDto, RenameDto } from './user.dto';
import { CurrentUser } from '@/auth/decorators/current-user.decorator';
import { SafeUser } from '@/auth/auth.dto';
import { PaginationResponse } from '@/shared/dtos/pagination-response.dto';

@ApiTags('2. users')
@Controller('users')
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class UserController {
  constructor(
    private userService: UserService
  ) {}

  @Post()
  @Roles(UserRoleEnum.SUPPER_ADMIN, UserRoleEnum.ADMIN)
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
              createdAt: '2023-01-01T00:00:00.000Z'
            }
          }
        }
      }
    }
  })
  async createUser(
    @Body() body: CreateUserDto,
    @CurrentUser() currentUser: CurrentUserDto,
  ): Promise<{ success: boolean, data: SafeUser }> {
    const newUser = await this.userService.createUser(body, currentUser.role);
    return {
      success: true,
      data: newUser,
    };
  }

  @Get('info')
  async getCurrentUserInfo(
    @CurrentUser() currentUser: CurrentUserDto,
  ): Promise<{ success: boolean, data: SafeUser }> {
    console.log('idddd: ', currentUser.id);
    const userInfo = await this.userService.getUserInfo(currentUser.id);
    return {
      success: true,
      data: userInfo
    };
  }

  @Get()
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
  async getUsers(
    @CurrentUser() currentUser: CurrentUserDto,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ): Promise<{ success: boolean, data: SafeUser[], pagination: PaginationResponse }> {
    const users = await this.userService.getUsers(
      currentUser.role,
      page || 1,
      limit || 10,
    );
    return {
      success: true,
      ...users,
    }
  }

  @Get(':id')
  @ApiResponse({ status: 200, description: 'Returns user information' })
  async getUserInfo(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<{ success: boolean, data: SafeUser }> {
    const userInfo = await this.userService.getUserInfo(id);
    return {
      success: true,
      data: userInfo
    };
  }

  @Patch(':id/rename')
  async renameUser(
    @Param('id', ParseIntPipe) id: number,
    @Body() newName: RenameDto,
    @CurrentUser() currentUser: CurrentUserDto,
  ): Promise<{ success: boolean, data: SafeUser }> {
    const updatedUser = await this.userService.rename(id, newName.name, currentUser.role);
    return {
      success: true,
      data: updatedUser
    };
  }

  @Delete(':id')
  async deleteUser(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() currentUser: CurrentUserDto,
  ): Promise<{ success: boolean }> {
    const res = await this.userService.deleteUser(id, currentUser.role);
    return {
      success: res
    };
  }
  
  @Patch('change-password')
  async changePassword(
    @CurrentUser() currentUser: CurrentUserDto,
    @Body() body: ChangePasswordDto,
  ): Promise<{ success: boolean }> {
    await this.userService.changePassword(currentUser.id, body.old_password, body.new_password);
    return {
      success: true,
    }
  }
}
