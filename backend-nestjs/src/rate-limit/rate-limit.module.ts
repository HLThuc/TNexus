import { RedisModule } from '@/redis/redis.module';
import { Global, Module } from '@nestjs/common';
import { DeviceRateLimitGuard } from './guards/device-rate-limit.guard';
import { IpRateLimitGuard } from './guards/ip-rate-limit.guard';
import { UserRateLimitGuard } from './guards/user-rate-limit.guard';
import { RateLimitService } from './rate-limit.service';

@Global()
@Module({
  imports: [RedisModule],
  providers: [RateLimitService, IpRateLimitGuard, UserRateLimitGuard, DeviceRateLimitGuard],
  exports: [RateLimitService, IpRateLimitGuard, UserRateLimitGuard, DeviceRateLimitGuard],
})
export class RateLimitModule {}
