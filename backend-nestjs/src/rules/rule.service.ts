import { AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { JwtPayload } from '@/auth/constants/auth.data';
import { DeviceService } from '@/devices/device.service';
import { RedisService } from '@/redis/redis.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { TelemetryScopeEnum } from '@/shared/data/common.enum';
import { RuleSharedService } from '@/shared/rules/rule.shared.service';
import { compareTelemetryData } from '@/shared/utils/compare.util';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { UserService } from '@/users/user.service';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DataSource } from 'typeorm/browser';
import { QueuedRuleThreshold, RuleActionTypeEnum, RuleConditionTypeEnum } from './constants/rule.data';
import { CreateRuleDto, UpdateRuleDto } from './dto/rule.dto';
import { RuleAction } from './entities/rule-action.entity';
import { Rule } from './entities/rule.entity';
import { RuleCreatedEvent } from './events/rule-created.event';
import { RuleDeletedEvent } from './events/rule-deleted.event';
import { RuleThresholdEvent } from './events/rule-threshold.event';
import { RuleUpdatedEvent } from './events/rule-updated.event';

/**
 * Service for managing rules and their actions
 * Handles rule creation, update, deletion, and threshold checking
 */
@Injectable()
export class RuleService implements OnModuleInit, OnModuleDestroy {
  private logger = new Logger(RuleService.name);
  private maxRulePerUser: number = 10;
  private flushAndRecreCb = () => this.flushAllAndRecreate();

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
    private readonly configService: ConfigService,
    private readonly ruleSharedService: RuleSharedService,
  ) {}

  /**
   * Initialize service on application bootstrap
   * Reloads active rules from database to Redis
   */
  async onModuleInit() {
    this.logger.log('Server started! Reloading active rules sequentially...');
    this.maxRulePerUser = +this.configService.get<number>('MAX_RULE_PER_USER', 10);
    await this.redisService.subscribeOnReadyEvent(this.flushAndRecreCb);
  }

  onModuleDestroy() {
    this.redisService.unsubscribeOnReadyEvent(this.flushAndRecreCb);
  }

  /**
   * Reloads all active rules from database to Redis on startup
   */
  private async flushAllAndRecreate() {
    const totalRules = await this.ruleRepository.count({
      where: { isActive: true },
    });
    if (totalRules === 0) {
      this.logger.log('No active rules found to sync on startup.');
      return;
    }
    let successCount = 0;
    let failCount = 0;

    for (let i = 0; i < totalRules; i += 200) {
      const activeRules = await this.ruleRepository.find({
        where: { isActive: true },
        take: 200,
        ...(i && { skip: i }),
        order: { id: 'ASC' },
      });
      for (const rule of activeRules) {
        try {
          await this.eventEmitter.emitAsync(RuleDeletedEvent.EVENT, new RuleDeletedEvent(rule));
          await this.eventEmitter.emitAsync(RuleCreatedEvent.EVENT, new RuleCreatedEvent(rule));

          successCount++;
          this.logger.log(`[${successCount}/${totalRules}] Loaded rule: ${rule.id}`);
        } catch (error) {
          failCount++;
          const errorMessage = error instanceof Error ? error.stack : String(error);
          this.logger.error(`[X] Failed to load rule ${rule.id}:`, errorMessage);
        }
      }
    }

    this.logger.log(`Startup sync finished! Success: ${successCount}, Failed: ${failCount}`);
  }

  /**
   * Creates a new rule with validation
   * @param payload CreateRuleDto containing rule data
   * @param currentUser JwtPayload of the current user
   */
  async createNewRule(payload: CreateRuleDto, currentUser: JwtPayload): Promise<Rule> {
    const userId = payload.userId || currentUser.id;
    if (payload.userId && payload.userId !== currentUser.id) {
      await this.userService.validateUserManager(currentUser, payload.userId);
    }
    if (payload.condition.type === RuleConditionTypeEnum.THRESHOLD) {
      const ruleCondition = payload.condition;
      await this.deviceService.validateDeviceOwnership(ruleCondition.deviceId, currentUser);
    }
    payload.ruleActions.sort((a, b) => a.executionOrder - b.executionOrder);
    for (const [index, action] of payload.ruleActions.entries()) {
      if (action.executionOrder !== index) {
        throw new BadRequestException(ExceptionMessages.EXECUTION_ORDER_INVALID);
      }
    }
    for (const action of payload.ruleActions) {
      if (action.actionType === RuleActionTypeEnum.SET_DATA) {
        const actionConfig = action.actionConfig;
        await this.deviceService.validateDeviceOwnership(actionConfig.deviceId, currentUser);
      }
    }
    const newRule = this.ruleRepository.create({
      userId,
      name: payload.name,
      condition: payload.condition,
      minInterval: payload.minInterval,
      isActive: payload.isActive,
    });
    return this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT pg_advisory_xact_lock(hashtextextended('rules:' || $1, 0))`, [userId]);
      const currentCount = await manager.count(Rule, {
        where: {
          userId,
        },
      });
      if (currentCount >= this.maxRulePerUser) {
        throw new BadRequestException(
          ExceptionMessages.MAX_RULE_PER_USER.replace('{max}', String(this.maxRulePerUser)),
        );
      }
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
      this.eventEmitter.emit(RuleCreatedEvent.EVENT, new RuleCreatedEvent(newRuleSaved));
      return newRuleSaved;
    });
  }

  /**
   * Gets a rule by its ID
   * @param id The rule ID to retrieve
   * @param currentUser Optional user context for validation
   */
  async getRuleById(id: string, currentUser?: JwtPayload): Promise<Rule> {
    return await this.ruleSharedService.getRuleById(id, currentUser);
  }

  /**
   * Gets all rules for a specific user
   * @param userId The user ID to filter by (optional)
   * @param currentUser The current user context
   */
  async getRulesByUserId(userId: string | undefined, currentUser: JwtPayload): Promise<Rule[]> {
    if (userId) {
      await this.userService.validateUserManager(currentUser, userId);
    }
    return await this.ruleRepository
      .createQueryBuilder('rule')
      .select(['rule.id', 'rule.userId', 'rule.name', 'rule.isActive', 'rule.condition', 'rule.minInterval'])
      .where('rule.userId = :userId', { userId: userId || currentUser.id })
      .getMany();
  }

  /**
   * Updates an existing rule
   * @param id The rule ID to update
   * @param payload UpdateRuleDto containing updated rule data
   * @param currentUser JwtPayload of the current user
   */
  async updateRule(id: string, payload: UpdateRuleDto, currentUser: JwtPayload): Promise<Rule> {
    const userId = payload.userId || currentUser.id;
    if (payload.userId && payload.userId !== currentUser.id) {
      await this.userService.validateUserManager(currentUser, payload.userId);
    }
    return await this.dataSource.transaction(async (manager) => {
      // if threshold type, validate device owner
      if (payload.condition.type === RuleConditionTypeEnum.THRESHOLD) {
        const ruleCondition = payload.condition;
        await this.deviceService.validateDeviceOwnership(ruleCondition.deviceId, currentUser);
      }
      payload.ruleActions.sort((a, b) => a.executionOrder - b.executionOrder);
      for (const [index, action] of payload.ruleActions.entries()) {
        if (action.executionOrder !== index) {
          throw new BadRequestException(ExceptionMessages.EXECUTION_ORDER_INVALID);
        }
      }
      for (const action of payload.ruleActions) {
        if (action.actionType === RuleActionTypeEnum.SET_DATA) {
          const actionConfig = action.actionConfig;
          await this.deviceService.validateDeviceOwnership(actionConfig.deviceId, currentUser);
        }
      }
      // delete old rule actions
      await manager.delete(RuleAction, {
        ruleId: id,
      });
      const updatedRule = await manager.save(Rule, {
        id: id,
        userId,
        name: payload.name,
        condition: payload.condition,
        minInterval: payload.minInterval,
        isActive: payload.isActive,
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
      this.eventEmitter.emit(RuleUpdatedEvent.EVENT, new RuleUpdatedEvent(updatedRule));
      return updatedRule;
    });
  }

  /**
   * Deletes a rule by ID
   * @param ruleId The rule ID to delete
   * @param currentUser JwtPayload of the current user
   */
  async deleteRule(ruleId: string, currentUser: JwtPayload): Promise<void> {
    const rule = await this.validateRuleOwnership(ruleId, currentUser);
    const res = await this.ruleRepository.delete({
      id: ruleId,
    });
    if (res.affected === 0) {
      throw new ForbiddenException(ExceptionMessages.DELETE_RULE_FAILED);
    }
    this.eventEmitter.emit(RuleDeletedEvent.EVENT, new RuleDeletedEvent(rule));
  }

  /**
   * Gets a rule action by rule ID and execution order
   * @param ruleId The rule ID to search for
   * @param executionOrder The execution order of the action
   */
  async getActionByRuleIdAndOrder(ruleId: string, executionOrder: number): Promise<RuleAction> {
    return await this.ruleSharedService.getActionByRuleIdAndOrder(ruleId, executionOrder);
  }

  /**
   * Gets total number of actions for a rule
   * @param ruleId The rule ID to count actions for
   */
  async getTotalActionNumber(ruleId: string): Promise<number> {
    return await this.ruleActionRepository.count({
      where: {
        ruleId,
      },
    });
  }

  /**
   * Checks if threshold rules should be deleted based on device and scope
   * @param deviceId The device ID to check
   * @param scope The telemetry or attribute scope
   * @param metricNames Array of metric names to check
   */
  async checkDeleteThreshold(deviceId: string, scope: TelemetryScopeEnum | AttributeScopeEnum, metricNames: string[]) {
    for (const metricName of metricNames) {
      const key = RedisKey.ruleThreshold(deviceId, scope, metricName);
      const existKey = await this.redisService.redisClient.exists(key);
      if (existKey) {
        const rawData = await this.redisService.get(key);
        if (!rawData) {
          throw new InternalServerErrorException(ExceptionMessages.REDIS_KEY_NULL_DATA);
        }
        const data = JSON.parse(rawData) as QueuedRuleThreshold;
        const rule = await this.ruleRepository.findOne({
          where: {
            id: data.ruleId,
          },
        });
        if (!rule) {
          throw new InternalServerErrorException(ExceptionMessages.RULE_IN_REDIS_NOT_IN_DB);
        }
        rule.isActive = false;
        await this.ruleRepository.save(rule);
        this.eventEmitter.emit(RuleDeletedEvent.EVENT, new RuleDeletedEvent(rule));
      }
    }
  }

  /**
   * Checks threshold conditions and processes actions if met
   * @param deviceId The device ID to check
   * @param scope The telemetry or attribute scope
   * @param metricName The metric name to check
   * @param newValue The new value for comparison
   */
  async checkThresholdAndProcess(
    deviceId: string,
    scope: TelemetryScopeEnum | AttributeScopeEnum,
    metricName: string,
    newValue: any,
  ): Promise<void> {
    const key = RedisKey.ruleThreshold(deviceId, scope, metricName);
    const existKey = await this.redisService.redisClient.exists(key);
    if (existKey) {
      const rawData = await this.redisService.get(key);
      if (!rawData) {
        throw new InternalServerErrorException(ExceptionMessages.REDIS_KEY_NULL_DATA);
      }
      const data = JSON.parse(rawData) as QueuedRuleThreshold;
      const now = new Date();
      // if has rust run then skip this time
      if (data.lastRun && now.getTime() - data.lastRun < data.minInterval * 1000) {
        return;
      }
      if (!compareTelemetryData(newValue, data.value, data.operator)) {
        // if not satisfy then bypass this update telemetry
        return;
      }
      const firstAction = await this.ruleActionRepository.findOne({
        where: {
          ruleId: data.ruleId,
          executionOrder: 0,
        },
      });
      const totatActionNumber = await this.getTotalActionNumber(data.ruleId);
      if (!firstAction) {
        throw new InternalServerErrorException(ExceptionMessages.RULE_ACTION_NOT_FOUND_SHORT);
      }
      data.lastRun = now.getTime();
      // update last run
      await this.redisService.set(key, data);
      this.eventEmitter.emit(
        RuleThresholdEvent.EVENT,
        new RuleThresholdEvent(data.ruleId, totatActionNumber, firstAction),
      );
    }
  }

  /**
   * Validates ownership of a rule for the current user
   * @param ruleId The rule ID to validate
   * @param currentUser JwtPayload of the current user
   */
  async validateRuleOwnership(ruleId: string, currentUser: JwtPayload): Promise<Rule> {
    return await this.ruleSharedService.validateRuleOwnership(ruleId, currentUser);
  }
}
