import { CurrentUser } from '@/auth/decorators/current-user.decorator';
import { Roles } from '@/auth/decorators/roles.decorator';
import { RolesGuard } from '@/auth/guards/roles.guard';
import { RateLimitKey } from '@/rate-limit/constants/rate-limit-key';
import { UserRateLimit } from '@/rate-limit/constants/rate-limit.data';
import { UserRateLimitGuard } from '@/rate-limit/guards/user-rate-limit.guard';
import { ApiV1Prefix } from '@/shared/configs/api-prefix.config';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { bigIntIdDto } from '@/shared/dto/common.dto';
import { CursorBasedPagiResponse, PaginationResponse } from '@/shared/dto/pagination.dto';
import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SafeUser, UserRoleEnum } from './constants/user.data';
import { ChangePasswordDto, CreateUserDto, CurrentUserDto, GetUserDto, RenameDto } from './dto/user.dto';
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
    content: {
      'application/json': {
        examples: {
          userExample: {
            value: {
              id: '5',
              parentId: '1',
              email: 'abc1@example.com',
              name: 'admin1',
              role: 'USER',
              status: 'ACTIVE',
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid user input',
    content: {
      'application/json': {
        example: { statusCode: 400, message: 'Bad Request' },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: `Unauthorized; ${ExceptionMessages.USER_HAS_BEEN_DELETED}`,
    content: {
      'application/json': {
        examples: {
          unauthorized: {
            value: { statusCode: 401, message: 'Unauthorized' },
          },
          userDeleted: {
            value: { statusCode: 401, message: ExceptionMessages.USER_HAS_BEEN_DELETED },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 403,
    description: `${ExceptionMessages.NO_PERMISSION}; ${ExceptionMessages.EMAIL_ALREADY_USED}`,
    content: {
      'application/json': {
        examples: {
          noPermission: {
            value: { statusCode: 403, message: ExceptionMessages.NO_PERMISSION },
          },
          emailAlreadyUsed: {
            value: { statusCode: 403, message: ExceptionMessages.EMAIL_ALREADY_USED },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 429,
    description: ExceptionMessages.TOO_MANY_REQUESTS,
    content: {
      'application/json': {
        example: { statusCode: 429, message: ExceptionMessages.TOO_MANY_REQUESTS },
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
  @UserRateLimit(RateLimitKey.UserGetMe)
  @ApiOperation({
    summary: 'Get current user info',
    description: 'Retrieves the information of the currently authenticated user.',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns current user information',
    content: {
      'application/json': {
        examples: {
          currentUserExample: {
            value: {
              id: '1',
              parentId: null,
              email: 'admin@example.com',
              name: 'Super Admin',
              role: 'SUPER_ADMIN',
              status: 'ACTIVE',
              createdAt: '2026-10-31T09:58:24.375Z',
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: `Unauthorized; ${ExceptionMessages.USER_HAS_BEEN_DELETED}`,
    content: {
      'application/json': {
        examples: {
          unauthorized: {
            value: { statusCode: 401, message: 'Unauthorized' },
          },
          userDeleted: {
            value: { statusCode: 401, message: ExceptionMessages.USER_HAS_BEEN_DELETED },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: ExceptionMessages.USER_NOT_FOUND,
    content: {
      'application/json': {
        example: { statusCode: 404, message: ExceptionMessages.USER_NOT_FOUND },
      },
    },
  })
  @ApiResponse({
    status: 429,
    description: ExceptionMessages.TOO_MANY_REQUESTS,
    content: {
      'application/json': {
        example: { statusCode: 429, message: ExceptionMessages.TOO_MANY_REQUESTS },
      },
    },
  })
  async getCurrentUserInfo(@CurrentUser() currentUser: CurrentUserDto): Promise<{ success: boolean; data: SafeUser }> {
    const userInfo = await this.userService.getUserInfo(currentUser.id, currentUser);
    return {
      success: true,
      data: userInfo,
    };
  }

  @Get()
  @UserRateLimit(RateLimitKey.UserList)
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
  @ApiQuery({
    name: 'keyword',
    required: false,
    type: String,
    description: 'search keywords, search by email and name, case-insensitive',
  })
  @ApiQuery({
    name: 'role',
    required: false,
    type: String,
    enum: UserRoleEnum,
    description: 'filter by user role, default not affect',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns user information',
    content: {
      'application/json': {
        examples: {
          getUserExample: {
            value: {
              success: true,
              data: [
                {
                  id: '5',
                  parentId: '1',
                  email: 'abc1@example.com',
                  name: 'admin1',
                  role: 'USER',
                  status: 'ACTIVE',
                  createdAt: '2026-10-31T09:58:24.375Z',
                },
              ],
              pagination: {
                page: 1,
                limit: 10,
                totalPage: 1,
                totalItem: 1,
                canNext: false,
                canPrev: false,
              },
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: ExceptionMessages.PAGE_OUT_OF_RANGE,
    content: {
      'application/json': {
        example: { statusCode: 400, message: ExceptionMessages.PAGE_OUT_OF_RANGE },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: `Unauthorized; ${ExceptionMessages.USER_HAS_BEEN_DELETED}`,
    content: {
      'application/json': {
        examples: {
          unauthorized: {
            value: { statusCode: 401, message: 'Unauthorized' },
          },
          userDeleted: {
            value: { statusCode: 401, message: ExceptionMessages.USER_HAS_BEEN_DELETED },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 429,
    description: ExceptionMessages.TOO_MANY_REQUESTS,
    content: {
      'application/json': {
        example: { statusCode: 429, message: ExceptionMessages.TOO_MANY_REQUESTS },
      },
    },
  })
  async getUsers(
    @CurrentUser() currentUser: CurrentUserDto,
    @Query() query: GetUserDto,
  ): Promise<{
    success: boolean;
    data: SafeUser[];
    pagination: PaginationResponse | CursorBasedPagiResponse;
  }> {
    const { page, limit, lastId, keyword, role } = query;
    const users = await this.userService.getUsers(currentUser, page, lastId, limit || 10, keyword, role);
    return {
      success: true,
      ...users,
    };
  }

  @Get(':id')
  @UserRateLimit(RateLimitKey.UserGetById)
  @ApiParam({
    name: 'id',
    required: true,
    type: String,
    description: 'User Id (e.g. 1, 2...).',
  })
  @ApiOperation({
    summary: 'Get user info by ID',
    description: 'Retrieves the information of a specific user identified by the provided ID.',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns user information',
    content: {
      'application/json': {
        examples: {
          getUserExample: {
            value: {
              id: '2',
              parentId: '1',
              email: 'admin1@example.com',
              name: 'admin1',
              role: 'ADMIN',
              status: 'ACTIVE',
              createdAt: '2026-10-31T09:58:24.375Z',
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid request',
    content: {
      'application/json': {
        example: { statusCode: 400, message: 'Bad Request' },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: `Unauthorized; ${ExceptionMessages.USER_HAS_BEEN_DELETED}`,
    content: {
      'application/json': {
        examples: {
          unauthorized: {
            value: { statusCode: 401, message: 'Unauthorized' },
          },
          userDeleted: {
            value: { statusCode: 401, message: ExceptionMessages.USER_HAS_BEEN_DELETED },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: ExceptionMessages.USER_NOT_FOUND,
    content: {
      'application/json': {
        example: { statusCode: 404, message: ExceptionMessages.USER_NOT_FOUND },
      },
    },
  })
  @ApiResponse({
    status: 429,
    description: ExceptionMessages.TOO_MANY_REQUESTS,
    content: {
      'application/json': {
        example: { statusCode: 429, message: ExceptionMessages.TOO_MANY_REQUESTS },
      },
    },
  })
  async getUserInfo(
    @Param() param: bigIntIdDto,
    @CurrentUser() currentUser: CurrentUserDto,
  ): Promise<{ success: boolean; data: SafeUser }> {
    const userInfo = await this.userService.getUserInfo(param.id, currentUser);
    return {
      success: true,
      data: userInfo,
    };
  }

  @Get(':id/set-password-url')
  @ApiParam({
    name: 'id',
    required: true,
    type: String,
    description: 'User Id (e.g. 1, 2...).',
  })
  @Roles(UserRoleEnum.SUPER_ADMIN)
  @ApiOperation({
    summary: 'Generate reset password URL',
    description: 'Generates a unique reset password URL for the specified user. Requires SUPER_ADMIN role.',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns the generated reset password URL',
    content: {
      'application/json': {
        examples: {
          resetPasswordUrlExample: {
            value: {
              success: true,
              data: {
                url: 'https://example.com/reset-password?token=abc123xyz',
              },
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid request',
    content: {
      'application/json': {
        example: { statusCode: 400, message: 'Bad Request' },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: `Unauthorized; ${ExceptionMessages.USER_HAS_BEEN_DELETED}`,
    content: {
      'application/json': {
        examples: {
          unauthorized: {
            value: { statusCode: 401, message: 'Unauthorized' },
          },
          userDeleted: {
            value: { statusCode: 401, message: ExceptionMessages.USER_HAS_BEEN_DELETED },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 403,
    description: ExceptionMessages.NO_AUTHORITY,
    content: {
      'application/json': {
        example: { statusCode: 403, message: ExceptionMessages.NO_AUTHORITY },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: ExceptionMessages.USER_NOT_FOUND,
    content: {
      'application/json': {
        example: { statusCode: 404, message: ExceptionMessages.USER_NOT_FOUND },
      },
    },
  })
  @ApiResponse({
    status: 429,
    description: ExceptionMessages.TOO_MANY_REQUESTS,
    content: {
      'application/json': {
        example: { statusCode: 429, message: ExceptionMessages.TOO_MANY_REQUESTS },
      },
    },
  })
  async getResetPasswordUrl(@Param() param: bigIntIdDto): Promise<{ success: true; data: { url: string } }> {
    const url = await this.userService.generateResetPasswordUrl(param.id);
    return {
      success: true,
      data: { url },
    };
  }

  @Patch(':id/rename')
  @ApiParam({
    name: 'id',
    required: true,
    type: String,
    description: 'User Id (e.g. 1, 2...).',
  })
  @UserRateLimit(RateLimitKey.UserRename)
  @ApiOperation({
    summary: 'Rename a user',
    description: 'Updates the name of an existing user identified by ID. Requires appropriate permissions.',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns updated user information',
    content: {
      'application/json': {
        examples: {
          renameExample: {
            value: {
              id: '1',
              parentId: null,
              email: 'admin@example.com',
              name: 'Admin Name',
              role: 'SUPER_ADMIN',
              status: 'ACTIVE',
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: ExceptionMessages.UPDATE_USER_NAME_FAILED,
    content: {
      'application/json': {
        example: { statusCode: 400, message: ExceptionMessages.UPDATE_USER_NAME_FAILED },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: `Unauthorized; ${ExceptionMessages.USER_HAS_BEEN_DELETED}`,
    content: {
      'application/json': {
        examples: {
          unauthorized: {
            value: { statusCode: 401, message: 'Unauthorized' },
          },
          userDeleted: {
            value: { statusCode: 401, message: ExceptionMessages.USER_HAS_BEEN_DELETED },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: ExceptionMessages.USER_NOT_FOUND,
    content: {
      'application/json': {
        example: { statusCode: 404, message: ExceptionMessages.USER_NOT_FOUND },
      },
    },
  })
  @ApiResponse({
    status: 429,
    description: ExceptionMessages.TOO_MANY_REQUESTS,
    content: {
      'application/json': {
        example: { statusCode: 429, message: ExceptionMessages.TOO_MANY_REQUESTS },
      },
    },
  })
  async renameUser(
    @Param() param: bigIntIdDto,
    @Body() newName: RenameDto,
    @CurrentUser() currentUser: CurrentUserDto,
  ): Promise<{ success: boolean; data: SafeUser }> {
    const updatedUser = await this.userService.rename(param.id, newName.name, currentUser);
    return {
      success: true,
      data: updatedUser,
    };
  }

  @Delete(':id')
  @ApiParam({
    name: 'id',
    required: true,
    type: String,
    description: 'User Id (e.g. 1, 2...).',
  })
  @UserRateLimit(RateLimitKey.UserDelete)
  @ApiOperation({
    summary: 'Delete a user',
    description: 'Deletes the user identified by ID. Requires appropriate permissions.',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns success status',
    content: {
      'application/json': {
        examples: {
          deleteExample: {
            value: {
              success: true,
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: ExceptionMessages.DELETE_USER_FAILED,
    content: {
      'application/json': {
        example: { statusCode: 400, message: ExceptionMessages.DELETE_USER_FAILED },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: `Unauthorized; ${ExceptionMessages.USER_HAS_BEEN_DELETED}`,
    content: {
      'application/json': {
        examples: {
          unauthorized: {
            value: { statusCode: 401, message: 'Unauthorized' },
          },
          userDeleted: {
            value: { statusCode: 401, message: ExceptionMessages.USER_HAS_BEEN_DELETED },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: ExceptionMessages.USER_NOT_FOUND,
    content: {
      'application/json': {
        example: { statusCode: 404, message: ExceptionMessages.USER_NOT_FOUND },
      },
    },
  })
  @ApiResponse({
    status: 429,
    description: ExceptionMessages.TOO_MANY_REQUESTS,
    content: {
      'application/json': {
        example: { statusCode: 429, message: ExceptionMessages.TOO_MANY_REQUESTS },
      },
    },
  })
  async deleteUser(
    @Param() param: bigIntIdDto,
    @CurrentUser() currentUser: CurrentUserDto,
  ): Promise<{ success: boolean }> {
    const res = await this.userService.deleteUser(param.id, currentUser);
    return {
      success: res,
    };
  }

  @Patch('change-password')
  @UserRateLimit(RateLimitKey.UserChangePassword)
  @ApiOperation({
    summary: 'Change user password',
    description: "Changes the current authenticated user's password using old and new passwords.",
  })
  @ApiResponse({
    status: 200,
    description: 'Returns success status',
    content: {
      'application/json': {
        examples: {
          changePasswordExample: {
            value: {
              success: true,
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid request',
    content: {
      'application/json': {
        example: { statusCode: 400, message: 'Bad Request' },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: `Unauthorized; ${ExceptionMessages.USER_HAS_BEEN_DELETED}`,
    content: {
      'application/json': {
        examples: {
          unauthorized: {
            value: { statusCode: 401, message: 'Unauthorized' },
          },
          userDeleted: {
            value: { statusCode: 401, message: ExceptionMessages.USER_HAS_BEEN_DELETED },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 403,
    description: `${ExceptionMessages.PASSWORD_MUST_DIFFER}; ${ExceptionMessages.WRONG_OLD_PASSWORD}`,
    content: {
      'application/json': {
        examples: {
          passwordMustDiffer: {
            value: { statusCode: 403, message: ExceptionMessages.PASSWORD_MUST_DIFFER },
          },
          wrongOldPassword: {
            value: { statusCode: 403, message: ExceptionMessages.WRONG_OLD_PASSWORD },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: ExceptionMessages.USER_NOT_FOUND,
    content: {
      'application/json': {
        example: { statusCode: 404, message: ExceptionMessages.USER_NOT_FOUND },
      },
    },
  })
  @ApiResponse({
    status: 429,
    description: ExceptionMessages.TOO_MANY_REQUESTS,
    content: {
      'application/json': {
        example: { statusCode: 429, message: ExceptionMessages.TOO_MANY_REQUESTS },
      },
    },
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
