import { AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { DeviceService } from '@/devices/device.service';
import { RedisService } from '@/redis/redis.service';
import { TelemetryScopeEnum } from '@/shared/data/common.enum';
import { compareTelemetryData } from '@/shared/utils/compare.util';
import { CurrentUserDto } from '@/users/dto/user.dto';
import { UserService } from '@/users/user.service';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DataSource } from 'typeorm/browser';
import {
  QueuedRuleThreshold,
  RuleActionTypeEnum,
  RuleConditionTypeEnum,
} from './constants/rule.data';
import { CreateRuleDto, UpdateRuleDto } from './dto/rule.dto';
import { RuleAction } from './entities/rule-action.entity';
import { Rule } from './entities/rule.entity';
import { RuleCreatedEvent } from './events/rule-created.event';
import { RuleDeletedEvent } from './events/rule-deleted.event';
import { RuleThresholdEvent } from './events/rule-threshold.event';
import { RuleUpdatedEvent } from './events/rule-updated.event';

@Injectable()
export class RuleService {
  constructor(
    @InjectRepository(Rule)
    private readonly ruleRepository: Repository<Rule>,
    @InjectRepository(RuleAction)
    private readonly ruleActionRepository: Repository<RuleAction>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly deviceService: DeviceService,
    private readonly userService: UserService,
    private readonly redisService: RedisService,
    private readonly eventEmitter: EventEmitter2,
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
      payload.ruleActions.sort((a, b) => a.executionOrder - b.executionOrder);
      // start executionOrder must be 1
      if (payload.ruleActions[0].executionOrder !== 1) {
        throw new BadRequestException(
          'ruleActions executionOrder must start from 1',
        );
      }
      const actionCount = payload.ruleActions.length;
      // executionOrder end = ruleActions total number
      if (payload.ruleActions[actionCount - 1].executionOrder !== actionCount) {
        throw new BadRequestException(
          'The `executionOrder` values in the array must be in ascending order.',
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
      this.eventEmitter.emit(
        RuleCreatedEvent.EVENT,
        new RuleCreatedEvent(newRuleSaved),
      );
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
      this.eventEmitter.emit(
        RuleUpdatedEvent.EVENT,
        new RuleUpdatedEvent(updatedRule),
      );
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

  async getActionByRuleIdAndOrder(
    ruleId: string,
    executionOrder: number,
  ): Promise<RuleAction> {
    const action = await this.ruleActionRepository.findOne({
      where: {
        ruleId,
        executionOrder,
      },
    });
    if (!action) {
      throw new InternalServerErrorException(
        `rule action ${ruleId}:${executionOrder} not found`,
      );
    }
    return action;
  }

  async getTotalActionNumber(ruleId: string): Promise<number> {
    return await this.ruleActionRepository.count({
      where: {
        ruleId,
      },
    });
  }

  async checkDeleteThreshold(
    deviceId: string,
    scope: TelemetryScopeEnum | AttributeScopeEnum,
    metricNames: string[],
  ) {
    for (const metricName of metricNames) {
      const key = `threshold-${deviceId}-${scope}-${metricName}`;
      const existKey = await this.redisService.hasKey(key);
      if (existKey) {
        const rawData = await this.redisService.get(key);
        if (!rawData) {
          throw new InternalServerErrorException(
            'Redis: existing key but data is null',
          );
        }
        const data = JSON.parse(rawData) as QueuedRuleThreshold;
        const rule = await this.ruleRepository.findOne({
          where: {
            id: data.ruleId,
          },
        });
        if (!rule) {
          throw new InternalServerErrorException(
            'rule existing in redis but not found in DB',
          );
        }
        rule.isActive = false;
        await this.ruleRepository.save(rule);
        this.eventEmitter.emit(
          RuleDeletedEvent.EVENT,
          new RuleDeletedEvent(rule),
        );
      }
    }
  }

  async checkHandleThreshold(
    deviceId: string,
    scope: TelemetryScopeEnum | AttributeScopeEnum,
    metricName: string,
    newValue: any,
  ): Promise<void> {
    const key = `threshold-${deviceId}-${scope}-${metricName}`;
    const existKey = await this.redisService.hasKey(key);
    if (existKey) {
      const rawData = await this.redisService.get(key);
      if (!rawData) {
        throw new InternalServerErrorException(
          'Redis: existing key but data is null',
        );
      }
      const data = JSON.parse(rawData) as QueuedRuleThreshold;
      const now = new Date();
      // if has rust run then skip this time
      if (
        data.lastRun &&
        now.getTime() - data.lastRun.getTime() < data.maxInterval
      ) {
        return;
      }
      if (!compareTelemetryData(newValue, data.value, data.operator)) {
        // if not satisfy then bypass this update telemetry
        return;
      }
      const firstAction = await this.ruleActionRepository.findOne({
        where: {
          ruleId: data.ruleId,
          executionOrder: 1,
        },
      });
      const totatActionNumber = await this.getTotalActionNumber(data.ruleId);
      if (!firstAction) {
        throw new InternalServerErrorException('ruleAction not found');
      }
      data.lastRun = now;
      // update last run
      await this.redisService.set(key, JSON.stringify(data));
      this.eventEmitter.emit(
        RuleThresholdEvent.EVENT,
        new RuleThresholdEvent(data.ruleId, totatActionNumber, firstAction),
      );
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
