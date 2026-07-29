import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiResponse } from '@nestjs/swagger';

@ApiTags('users')
@Controller('users')
export class UserController {
  @Get()
  @ApiResponse({ status: 200, description: 'Returns a hello message' })
  getUser(): string {
    return 'oke user';
  }
}