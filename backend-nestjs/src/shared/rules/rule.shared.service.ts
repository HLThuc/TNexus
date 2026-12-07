import { JwtPayload } from '@/auth/constants/auth.data';
import { RuleAction } from '@/rules/entities/rule-action.entity';
import { Rule } from '@/rules/entities/rule.entity';
import { UserService } from '@/users/user.service';
import { ForbiddenException, Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ExceptionMessages } from '../data/common.constant';

@Injectable()
export class RuleSharedService {
  constructor(
    @InjectRepository(Rule)
    private readonly ruleRepository: Repository<Rule>,
    @InjectRepository(RuleAction)
    private readonly ruleActionRepository: Repository<RuleAction>,
    private readonly userService: UserService,
  ) {}

  async getRuleById(id: string, currentUser?: JwtPayload): Promise<Rule> {
    if (currentUser) {
      await this.validateRuleOwnership(id, currentUser);
    }
    const rule = await this.ruleRepository
      .createQueryBuilder('rule')
      .leftJoinAndSelect('rule.user', 'user')
      .select([
        'rule.id',
        'rule.userId',
        'rule.name',
        'rule.isActive',
        'rule.condition',
        'rule.minInterval',
        'user.id',
        'user.name',
        'user.email',
        'user.role',
      ])
      .leftJoinAndSelect('rule.ruleActions', 'actions')
      .where('rule.id = :id', { id })
      .getOne();
    if (!rule) {
      throw new NotFoundException(ExceptionMessages.RULE_NOT_FOUND);
    }
    return rule;
  }

  async validateRuleOwnership(ruleId: string, currentUser: JwtPayload): Promise<Rule> {
    const rule = await this.ruleRepository.findOne({
      where: {
        id: ruleId,
      },
    });
    if (!rule) {
      throw new ForbiddenException(ExceptionMessages.NO_AUTHORITY_FOR_USER);
    }
    await this.userService.validateUserManager(currentUser, rule.userId);
    return rule;
  }

  async getActionByRuleIdAndOrder(ruleId: string, executionOrder: number): Promise<RuleAction> {
    const action = await this.ruleActionRepository.findOne({
      where: {
        ruleId,
        executionOrder,
      },
    });
    if (!action) {
      throw new InternalServerErrorException(
        ExceptionMessages.RULE_ACTION_NOT_FOUND.replace('{ruleId}', String(ruleId)).replace(
          '{executionOrder}',
          String(executionOrder),
        ),
      );
    }
    return action;
  }
}
