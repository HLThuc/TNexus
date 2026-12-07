import { DeviceModule } from '@/devices/device.module';
import { RedisModule } from '@/redis/redis.module';
import { RuleSharedModule } from '@/shared/rules/rule.shared.module';
import { UserModule } from '@/users/user.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RuleAction } from './entities/rule-action.entity';
import { Rule } from './entities/rule.entity';
import { RuleController } from './rule.controller';
import { RuleService } from './rule.service';

@Module({
  imports: [TypeOrmModule.forFeature([Rule, RuleAction]), RedisModule, DeviceModule, UserModule, RuleSharedModule],
  controllers: [RuleController],
  exports: [RuleService],
  providers: [RuleService],
})
export class RulesModule {}
