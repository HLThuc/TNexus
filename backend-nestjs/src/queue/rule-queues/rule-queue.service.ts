import { AttributeService } from '@/attributes/attribute.service';
import { EventStatusEnum, EventTypeEnum } from '@/events/constants/event.data';
import { RedisService } from '@/redis/redis.service';
import { RuleActionType } from '@/rules/constants/rule-action.data';
import {
  QueuedActionRule,
  QueuedRule,
  QueuedRuleThreshold,
  RuleActionTypeEnum,
  RuleConditionTypeEnum,
  RuleMetaData,
  SubConditionTypeEnum,
} from '@/rules/constants/rule.data';
import { RuleMetaDto } from '@/rules/dto/rule.dto';
import { Rule } from '@/rules/entities/rule.entity';
import { RuleService } from '@/rules/rule.service';
import { bullMqRedisClient } from '@/shared/configs/redis.config';
import { ExceptionMessages, WEEKDAY_MAP } from '@/shared/data/common.constant';
import { TelemetryScopeEnum } from '@/shared/data/common.enum';
import { getLocalTime, validateInstance } from '@/shared/utils/common.util';
import { EventUtil } from '@/shared/utils/event.util';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { telemetryToAttributeScope } from '@/shared/utils/scope.mapper';
import { TelemetryService } from '@/telemetry/telemetry.service';
import { Injectable, InternalServerErrorException, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { JobsOptions, Queue } from 'bullmq';
import EventEmitter2 from 'eventemitter2';
import { QueueNameEnum } from '../constants/rule-queue.data';

@Injectable()
export class RuleQueueService implements OnModuleInit, OnModuleDestroy {
  private logger = new Logger(RuleQueueService.name);
  private ruleQueue!: Queue;
  private ruleActionQueue!: Queue;
  readonly cleanJobName = 'clean';

  constructor(
    private readonly redisService: RedisService,
    private readonly ruleService: RuleService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  onModuleInit() {
    this.ruleQueue = new Queue(QueueNameEnum.RULE, {
      connection: bullMqRedisClient,
    });
    this.ruleActionQueue = new Queue(QueueNameEnum.RULE_ACTION, {
      connection: bullMqRedisClient,
    });
  }

  /**
   * @description Clean up queues when module is destroyed
   */
  async onModuleDestroy() {
    await this.ruleQueue.close();
    await this.ruleActionQueue.close();
  }

  /**
   * Adds a rule to the queue for execution
   * Handles different rule types: THRESHOLD, ONCE, SCHEDULE_DAILY, SCHEDULE_WEEKLY, SCHEDULE_MONTHLY
   */
  async addRule(ruleId: string, data: Rule): Promise<void> {
    const condition = data.condition;
    const ruleJobId = RedisKey.ruleJobId(ruleId);
    const metaData: RuleMetaData = {
      ruleId,
      name: data.name,
      userId: data.userId,
    };
    const redisMetaDataKey = RedisKey.ruleMetadata(ruleId);
    await this.redisService.set(redisMetaDataKey, metaData);

    // 1. THRESHOLD RULE: Save directly to Redis Key/Hash
    if (condition.type === RuleConditionTypeEnum.THRESHOLD) {
      const key = RedisKey.ruleThreshold(condition.deviceId, condition.scope, condition.metricName);
      const queuedData: QueuedRuleThreshold = {
        deviceId: condition.deviceId,
        scope: condition.scope,
        metricName: condition.metricName,
        value: condition.value,
        operator: condition.operator,
        minInterval: data.minInterval,
        lastRun: null,
        ruleId: ruleId,
      };
      await this.redisService.set(key, queuedData);
      return;
    }

    const totalActionNUmber = await this.ruleService.getTotalActionNumber(ruleId);
    const delayRaw = new Date(condition.startTime).getTime() - Date.now();
    const delay = delayRaw < 0 ? 0 : delayRaw;
    const payload: QueuedRule = {
      ruleId: ruleId,
      totalActionNumber: totalActionNUmber,
      disableRuleAtRun: false,
    };
    const jobOptions: JobsOptions = {
      jobId: ruleJobId,
      delay,
      removeOnComplete: true,
    };

    // 2. ONCE RULE: Delayed Job
    if (condition.type === RuleConditionTypeEnum.ONCE) {
      payload.disableRuleAtRun = true;
      await this.ruleQueue.add(ruleJobId, payload, jobOptions);
      return;
    }

    const { minute, hour, day, weekday } = getLocalTime(condition.startTime, condition.timeZone);
    let cronPattern = '';

    // 3. REPEATABLE SCHEDULES: Cron Job Scheduler
    if (condition.type === RuleConditionTypeEnum.SCHEDULE_DAILY) {
      cronPattern = `${minute} ${hour} * * *`;
    } else if (condition.type === RuleConditionTypeEnum.SCHEDULE_WEEKLY) {
      if (delayRaw >= 0 && !condition.days.includes(weekday)) {
        await this.ruleQueue.add(ruleJobId, payload, jobOptions);
      }
      const cronDays = condition.days.map((day) => WEEKDAY_MAP[day]).join(',');
      cronPattern = `${minute} ${hour} * * ${cronDays}`;
    } else if (condition.type === RuleConditionTypeEnum.SCHEDULE_MONTHLY) {
      if (delayRaw >= 0 && !condition.days.includes(day)) {
        await this.ruleQueue.add(ruleJobId, payload, jobOptions);
      }
      const cronDays = condition.days.join(',');
      cronPattern = `${minute} ${hour} ${cronDays} * *`;
    } else {
      throw new InternalServerErrorException(ExceptionMessages.INVALID_RULE_CONDITION_TYPE);
    }

    // Schedule the rule using cron pattern
    await this.ruleQueue.upsertJobScheduler(
      RedisKey.ruleScheduleJobId(ruleId),
      {
        pattern: cronPattern,
        tz: condition.timeZone,
      },
      {
        name: `name of ${ruleJobId}`,
        data: payload,
        opts: { removeOnComplete: true, removeOnFail: true },
      },
    );
  }

  /**
   * @description Check if current time satisfies a time range condition
   * @param from Start time in HH:MM format
   * @param to End time in HH:MM format  
   * @param tzOffset Timezone offset in minutes
   * @returns true if current time is within the specified range, false otherwise
   */
  private checkSubConditionTimeRange(from: string, to: string, tzOffset: number): boolean {
    const [hourFromStr, minuteFromStr] = from.split(':');
    const [hourToStr, minuteToStr] = to.split(':');
    const hourFrom = Number(hourFromStr);
    const minuteFrom = Number(minuteFromStr);
    const hourTo = Number(hourToStr);
    const minuteTo = Number(minuteToStr);
    const now = new Date(Date.now() + tzOffset * 60_000);
    const fromWindowMinute = hourFrom * 60 + minuteFrom;
    const toWindowMinute = hourTo * 60 + minuteTo;
    const nowWindowMinute = now.getHours() * 60 + now.getMinutes();
    if (fromWindowMinute <= nowWindowMinute && nowWindowMinute <= toWindowMinute) return true;
    return false;
  }

  /**
   * @description Add a rule action to the queue for execution
   * @param ruleId ID of the rule that owns this action
   * @param executionOrder Order in which this action should be executed
   * @param totalActionNumber Total number of actions in this rule
   * @param firstAction Optional first action to use instead of fetching from service
   */
  async addRuleAction(
    telemetryService: TelemetryService,
    attributeService: AttributeService,
    ruleId: string,
    executionOrder: number,
    totalActionNumber: number,
    firstAction?: RuleActionType,
  ): Promise<void> {
    const action =
      firstAction || ((await this.ruleService.getActionByRuleIdAndOrder(ruleId, executionOrder)) as RuleActionType);
    if (executionOrder === 0) {
      const metaDataKey = RedisKey.ruleMetadata(ruleId);
      const res = await this.redisService.get(metaDataKey);
      if (res) {
        try {
          const metaData = validateInstance(RuleMetaDto, JSON.parse(res));
          EventUtil.pushEvent(
            this.eventEmitter,
            {
              type: EventTypeEnum.RULE_TRIGGERED,
              detail: { ...metaData },
              message: 'rule triggered',
              status: EventStatusEnum.ACTIVE,
            },
            metaData.userId,
          );
        } catch (err) {
          this.logger.error(`send event failed: ${err}`);
        }
      } else {
        this.logger.error(`rule metadata is null, ruleId: ${ruleId}`);
      }
    }
    const subCondition = action.subCondition;
    // check sub condition, bypass remain action if not satisfy
    if (subCondition) {
      if (subCondition.type === SubConditionTypeEnum.THRESHOLD) {
        let canContinue = false;
        if (subCondition.scope === TelemetryScopeEnum.TELEMETRY) {
          canContinue = await telemetryService.compareWithValue(
            subCondition.deviceId,
            subCondition.metricName,
            subCondition.operator,
            subCondition.value,
          );
        } else {
          canContinue = await attributeService.compareWithValue(
            subCondition.deviceId,
            telemetryToAttributeScope(subCondition.scope),
            subCondition.metricName,
            subCondition.operator,
            subCondition.value,
          );
        }
        if (!canContinue) return;
      } else if (subCondition.type === SubConditionTypeEnum.TIME_RANGE) {
        if (!this.checkSubConditionTimeRange(subCondition.from, subCondition.to, subCondition.tzOffset)) {
          return;
        }
      }
    }

    // check action
    let delay: number | undefined = undefined;
    if (action.actionType === RuleActionTypeEnum.DELAY) {
      delay = action.actionConfig.delayTime * 1000;
    }
    const jobId = RedisKey.genRuleActionJobId(ruleId);
    const payload: QueuedActionRule = {
      ruleId: ruleId,
      executingActionOrder: executionOrder,
      totalActionNumber: totalActionNumber,
    };
    const jobOptions: JobsOptions = {
      jobId,
      delay,
      removeOnComplete: true,
      removeOnFail: true,
      removeDependencyOnFailure: true,
    };
    const hsetData = JSON.stringify({
      time: new Date(),
    });
    // save rule action job id to remove later
    await this.redisService.redisClient.hset(RedisKey.ruleJobId(ruleId), { [jobId]: hsetData });
    await this.ruleActionQueue.add(QueueNameEnum.RULE_ACTION, payload, jobOptions);
  }

  /**
   * @description Remove all jobs related to a rule from queues and Redis
   * @param ruleId ID of the rule to remove
   * @param data Optional rule data for cleanup purposes
   */
  async removeRule(ruleId: string, data?: Rule): Promise<void> {
    const metaDataKey = RedisKey.ruleMetadata(ruleId);
    await this.redisService.del(metaDataKey);
    const jobId = RedisKey.ruleJobId(ruleId);
    const actionJobIds = await this.redisService.redisClient.hgetall(jobId);
    for (const actionJobId of Object.keys(actionJobIds)) {
      await this.ruleQueue.remove(actionJobId);
    }
    await this.ruleQueue.remove(jobId);
    await this.ruleQueue.removeJobScheduler(RedisKey.ruleScheduleJobId(ruleId));
    await this.redisService.del(jobId);
    if (data && data.condition.type === RuleConditionTypeEnum.THRESHOLD) {
      const condition = data.condition;
      const key = RedisKey.ruleThreshold(condition.deviceId, condition.scope, condition.metricName);
      await this.redisService.del(key);
    }
  }
}
