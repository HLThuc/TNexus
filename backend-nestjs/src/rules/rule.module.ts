import { DeviceModule } from '@/devices/device.module';
import { RateLimitModule } from '@/rate-limit/rate-limit.module';
import { RedisModule } from '@/redis/redis.module';
import { UserModule } from '@/users/user.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RuleAction } from './entities/rule-action.entity';
import { Rule } from './entities/rule.entity';
import { RuleController } from './rule.controller';
import { RuleService } from './rule.service';

@Module({
  imports: [TypeOrmModule.forFeature([Rule, RuleAction]), RedisModule, DeviceModule, UserModule, RateLimitModule],
  controllers: [RuleController],
  exports: [RuleService],
  providers: [RuleService],
})
export class RulesModule {}
