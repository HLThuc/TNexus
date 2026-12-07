import { RuleAction } from '@/rules/entities/rule-action.entity';
import { Rule } from '@/rules/entities/rule.entity';
import { UserModule } from '@/users/user.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RuleSharedService } from './rule.shared.service';

@Module({
  imports: [TypeOrmModule.forFeature([Rule, RuleAction]), UserModule],
  exports: [RuleSharedService],
  providers: [RuleSharedService],
})
export class RuleSharedModule {}
