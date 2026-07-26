import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiResponse } from '@nestjs/swagger';

@ApiTags('hello')
@Controller('hello')
export class HelloController {
  @Get()
  @ApiResponse({ status: 200, description: 'Returns a hello message' })
  getHello(): string {
    return 'Hello World!';
  }
}