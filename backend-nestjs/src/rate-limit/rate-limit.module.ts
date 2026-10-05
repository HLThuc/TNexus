import { RedisModule } from '@/redis/redis.module';
import { Module } from '@nestjs/common';
import { IpRateLimitGuard } from './guards/ip-rate-limit.guard';
import { RateLimitService } from './rate-limit.service';

@Module({
  imports: [RedisModule],
  providers: [RateLimitService, IpRateLimitGuard],
  exports: [RateLimitService, IpRateLimitGuard],
})
export class RateLimitModule {}
