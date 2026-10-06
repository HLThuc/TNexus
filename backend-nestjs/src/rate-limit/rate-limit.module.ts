import { RedisModule } from '@/redis/redis.module';
import { Module } from '@nestjs/common';
import { IpRateLimitGuard } from './guards/ip-rate-limit.guard';
import { UserRateLimitGuard } from './guards/user-rate-limit.guard';
import { RateLimitService } from './rate-limit.service';

@Module({
  imports: [RedisModule],
  providers: [RateLimitService, IpRateLimitGuard, UserRateLimitGuard],
  exports: [RateLimitService, IpRateLimitGuard, UserRateLimitGuard],
})
export class RateLimitModule {}
