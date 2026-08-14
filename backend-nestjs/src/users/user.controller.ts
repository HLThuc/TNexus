import { Controller, Get, Post } from '@nestjs/common';
import { ApiTags, ApiResponse } from '@nestjs/swagger';
import { User } from './entities/user.entity';

@ApiTags('users')
@Controller('users')
export class UserController {

  @Post()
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
  createUser(): User | null {
    return null;
  }

  @Get()
  @ApiResponse({ status: 200, description: 'Returns a hello message' })
  getUser(): string {
    return 'oke user';
  }
}