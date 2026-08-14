import { Controller, Get, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiResponse } from '@nestjs/swagger';

@ApiTags('hello')
@Controller('hello')
export class HelloController {

  @UseGuards(AuthGuard('jwt'))
  @Get()
  @ApiResponse({ status: 200, description: 'Returns a hello message' })
  getHello(): string {
    return 'Hello World!';
  }
}