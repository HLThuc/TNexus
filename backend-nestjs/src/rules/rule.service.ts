import { DeviceService } from '@/devices/device.service';
import { CurrentUserDto } from '@/users/user.dto';
import { UserService } from '@/users/user.service';
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DataSource } from 'typeorm/browser';
import { RuleAction } from './entities/rule-action.entity';
import { Rule } from './entities/rule.entity';
import { RuleActionTypeEnum, RuleConditionTypeEnum } from './rule.data';
import { CreateRuleDto, UpdateRuleDto } from './rule.dto';

@Injectable()
export class RuleService {
  constructor(
    @InjectRepository(Rule)
    private ruleRepository: Repository<Rule>,
    @InjectRepository(RuleAction)
    private ruleActionRepository: Repository<RuleAction>,
    @InjectDataSource()
    private dataSource: DataSource,
    private deviceService: DeviceService,
    private userService: UserService,
  ) {}

  async createNewRule(
    payload: CreateRuleDto,
    currentUser: CurrentUserDto,
  ): Promise<Rule> {
    await this.userService.validateUserManager(currentUser, payload.userId);
    return await this.dataSource.transaction(async (manager) => {
      if (payload.condition.type === RuleConditionTypeEnum.THRESHOLD) {
        const ruleCondition = payload.condition;
        await this.deviceService.validateDeviceOwnership(
          ruleCondition.deviceId,
          currentUser,
        );
      }
      for (const action of payload.ruleActions) {
        if (action.actionType === RuleActionTypeEnum.SET_DATA) {
          const actionConfig = action.actionConfig;
          await this.deviceService.validateDeviceOwnership(
            actionConfig.deviceId,
            currentUser,
          );
        }
      }
      const newRule = manager.create(Rule, {
        userId: payload.userId,
        name: payload.name,
        condition: payload.condition,
        maxInterval: payload.maxInterval,
      });
      const ruleActionRecords = payload.ruleActions.map((ruleAction, index) => {
        return manager.create(RuleAction, {
          actionType: ruleAction.actionType,
          subCondition: ruleAction.subCondition,
          actionConfig: ruleAction.actionConfig,
          executionOrder: index,
        });
      });
      const newRuleSaved = await manager.save(newRule);
      if (ruleActionRecords.length > 0) {
        await manager.save(
          RuleAction,
          ruleActionRecords.map((action) => {
            action.ruleId = newRuleSaved.id;
            return action;
          }),
        );
      }
      newRuleSaved.ruleActions = ruleActionRecords;
      return newRuleSaved;
    });
  }

  async getRuleById(id: string, currentUser?: CurrentUserDto): Promise<Rule> {
    if (currentUser) {
      await this.validateRuleOwnership(id, currentUser);
    }
    const rule = await this.ruleRepository
      .createQueryBuilder('rule')
      .leftJoinAndSelect('rule.ruleActions', 'actions')
      .where('rule.id = :id', { id })
      .getOne();
    if (!rule) {
      throw new NotFoundException('rule not found');
    }
    return rule;
  }

  async getRulesByUserId(
    userId: string | undefined,
    currentUser: CurrentUserDto,
  ): Promise<Rule[]> {
    if (userId) {
      await this.userService.validateUserManager(currentUser, userId);
    }
    return await this.ruleRepository
      .createQueryBuilder('rule')
      .leftJoinAndSelect('rule.ruleActions', 'actions')
      .where('rule.userId = :userId', { userId: userId || currentUser.id })
      .getMany();
  }

  async updateRule(
    id: string,
    payload: UpdateRuleDto,
    currentUser: CurrentUserDto,
  ): Promise<Rule> {
    await this.userService.validateUserManager(currentUser, payload.userId);
    return await this.dataSource.transaction(async (manager) => {
      // if threshold type, validate device owner
      if (payload.condition.type === RuleConditionTypeEnum.THRESHOLD) {
        const ruleCondition = payload.condition;
        await this.deviceService.validateDeviceOwnership(
          ruleCondition.deviceId,
          currentUser,
        );
      }
      for (const action of payload.ruleActions) {
        if (action.actionType === RuleActionTypeEnum.SET_DATA) {
          const actionConfig = action.actionConfig;
          await this.deviceService.validateDeviceOwnership(
            actionConfig.deviceId,
            currentUser,
          );
        }
      }
      // delete old rule actions
      await manager.delete(RuleAction, {
        ruleId: id,
      });
      const updatedRule = await manager.save(Rule, {
        id: id,
        userId: payload.userId,
        name: payload.name,
        condition: payload.condition,
        maxInterval: payload.maxInterval,
      });
      const ruleActionRecords = payload.ruleActions.map((ruleAction, index) => {
        return manager.create(RuleAction, {
          ruleId: id,
          actionType: ruleAction.actionType,
          subCondition: ruleAction.subCondition,
          actionConfig: ruleAction.actionConfig,
          executionOrder: index,
        });
      });
      if (ruleActionRecords.length > 0) {
        await manager.save(RuleAction, ruleActionRecords);
      }
      updatedRule.ruleActions = ruleActionRecords;
      return updatedRule;
    });
  }

  async deleteRule(ruleId: string, currentUser: CurrentUserDto): Promise<void> {
    await this.validateRuleOwnership(ruleId, currentUser);
    const res = await this.ruleRepository.delete({
      id: ruleId,
    });
    if (res.affected === 0) {
      throw new ForbiddenException('delete rule failed');
    }
  }

  async validateRuleOwnership(
    ruleId: string,
    currentUser: CurrentUserDto,
  ): Promise<Rule> {
    const rule = await this.ruleRepository.findOne({
      where: {
        id: ruleId,
      },
    });
    if (!rule) {
      throw new ForbiddenException(
        'You do not have the authority to perform this action for this userId.',
      );
    }
    await this.userService.validateUserManager(currentUser, rule.userId);
    return rule;
  }
}
