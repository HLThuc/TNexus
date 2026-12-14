import { RedisModule } from '@/redis/redis.module';
import { Module } from '@nestjs/common';
import { EmailService } from './email.service';

@Module({
  imports: [RedisModule],
  providers: [EmailService],
  exports: [EmailService],
})
export class EmailModule {}
