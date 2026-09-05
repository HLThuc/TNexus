import { RulesModule } from '@/rules/rule.module';
import { Module } from '@nestjs/common';

@Module({
  imports: [RulesModule],
  exports: [],
  providers: [],
})
export class QueueModule {}
