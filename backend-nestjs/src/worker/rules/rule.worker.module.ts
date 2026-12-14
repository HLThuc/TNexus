import { RedisModule } from '@/redis/redis.module';
import { RuleAction } from '@/rules/entities/rule-action.entity';
import { Rule } from '@/rules/entities/rule.entity';
import { RuleService } from '@/rules/rule.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DeviceWorkerModule } from '../devices/device.worker.module';
import { UserWorkerModule } from '../users/user.worker.module';

@Module({
  imports: [TypeOrmModule.forFeature([Rule, RuleAction]), UserWorkerModule, DeviceWorkerModule, RedisModule],
  exports: [RuleService],
  providers: [RuleService],
})
export class RuleWorkerModule {}
