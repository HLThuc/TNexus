import { Rule } from '@/rules/entities/rule.entity';
import { RuleSharedModule } from '@/shared/rules/rule.shared.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RuleWorkerService } from './rule.worker.service';

@Module({
  imports: [TypeOrmModule.forFeature([Rule]), RuleSharedModule],
  exports: [RuleWorkerService],
  providers: [RuleWorkerService],
})
export class RuleWorkerModule {}
