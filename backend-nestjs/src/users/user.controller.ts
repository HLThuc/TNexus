import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiTags, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { User } from './entities/user.entity';
import { UserService } from './user.service';
import { AuthGuard } from '@nestjs/passport';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { UserRoles } from './user.data';
import { CreateUserDto, CurrentUserDto, RenameDto } from './user.dto';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import { SafeUser } from 'src/auth/auth.dto';

@ApiTags('2. users')
@Controller('users')
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class UserController {
  constructor(
    private userService: UserService
  ) {}

  @Post()
  @Roles(UserRoles.SUPPER_ADMIN, UserRoles.ADMIN)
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
  ) {
    await this.userService.createUser(body, currentUser.role);
    return currentUser;
  }

  @Get()
  @ApiResponse({ status: 200, description: 'Returns a hello message' })
  getUser(): string {
    return 'oke user';
  }

  @Patch(':id/rename')
  async renameUser(
    @Param('id') id: number,
    @Body() newName: RenameDto,
    @CurrentUser() currentUser: CurrentUserDto,
  ): Promise<{ success: boolean, data: SafeUser }> {
    const updatedUser = await this.userService.rename(id, newName.name, currentUser.role);
    return {
      success: true,
      data: updatedUser
    };
  }
}
