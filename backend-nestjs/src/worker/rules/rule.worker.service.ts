import { JwtPayload } from '@/auth/constants/auth.data';
import { RuleAction } from '@/rules/entities/rule-action.entity';
import { Rule } from '@/rules/entities/rule.entity';
import { RuleSharedService } from '@/shared/rules/rule.shared.service';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

@Injectable()
export class RuleWorkerService {
  constructor(
    @InjectRepository(Rule)
    private readonly ruleRepository: Repository<Rule>,
    private readonly ruleSharedService: RuleSharedService,
  ) {}

  async getRuleById(id: string, currentUser?: JwtPayload): Promise<Rule> {
    return await this.ruleSharedService.getRuleById(id, currentUser);
  }

  async validateRuleOwnership(ruleId: string, currentUser: JwtPayload): Promise<Rule> {
    return await this.ruleSharedService.validateRuleOwnership(ruleId, currentUser);
  }

  async getRuleRecord(): Promise<Record<string, boolean>> {
    const totalRules = await this.ruleRepository.count();
    const result: Record<string, boolean> = {};
    for (let i = 0; i < totalRules; i += 200) {
      const rules = await this.ruleRepository.find({
        take: 200,
        ...(i && { skip: i }),
        order: { id: 'ASC' },
      });
      for (const rule of rules) {
        result[rule.id] = true;
      }
    }
    return result;
  }

  async disableRule(id: string): Promise<void> {
    await this.ruleRepository.update({ id }, { isActive: false });
  }

  async getActionByRuleIdAndOrder(ruleId: string, executionOrder: number): Promise<RuleAction> {
    return this.ruleSharedService.getActionByRuleIdAndOrder(ruleId, executionOrder);
  }
}
