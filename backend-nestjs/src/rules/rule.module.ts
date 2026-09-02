import { Module } from '@nestjs/common';
import { RuleController } from './rule.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Rule } from './entities/rule.entity';
import { RuleAction } from './entities/rule-action.entity';
import { RuleService } from './rule.service';
import { RedisModule } from '@/redis/redis.module';
import { DeviceModule } from '@/devices/device.module';
import { UserModule } from '@/users/user.module';

@Module({
    imports: [
        TypeOrmModule.forFeature([Rule, RuleAction]),
        RedisModule,
        DeviceModule,
        UserModule,
    ],
    controllers: [RuleController],
    exports: [RuleService],
    providers: [RuleService],
})
export class RulesModule {}
