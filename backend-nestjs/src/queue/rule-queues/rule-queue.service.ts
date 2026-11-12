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
import { telemetryToAttributeScope } from '@/shared/utils/scope.mapper';
import { TelemetryService } from '@/telemetry/telemetry.service';
import { Injectable, InternalServerErrorException, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { JobsOptions, Queue } from 'bullmq';
import { QueueNameEnum } from '../constants/rule-queue.data';

@Injectable()
export class RuleQueueService implements OnModuleInit, OnModuleDestroy {
  private logger = new Logger(RuleQueueService.name);
  private ruleQueue!: Queue;
  private ruleActionQueue!: Queue;
  readonly cleanJobName = 'clean';
  constructor(
    private redisService: RedisService,
    private ruleService: RuleService,
    private telemetryService: TelemetryService,
    private attributeService: AttributeService,
    private eventEmitter: EventEmitter2,
  ) {}

  async onModuleInit() {
    this.ruleQueue = new Queue(QueueNameEnum.RULE, {
      connection: bullMqRedisClient,
    });
    this.ruleActionQueue = new Queue(QueueNameEnum.RULE_ACTION, {
      connection: bullMqRedisClient,
    });
    await this.ruleQueue.upsertJobScheduler(
      this.cleanJobName,
      {
        pattern: '0 2 * * *',
        tz: 'UTC',
      },
      {
        name: this.cleanJobName,
        data: null,
        opts: { removeOnComplete: true, removeOnFail: true },
      },
    );
  }

  getRuleJobId(ruleId: string): string {
    return `rule-${ruleId}`;
  }

  getScheduleJobId(ruleId: string): string {
    return `rule-schedule-${ruleId}`;
  }

  getMetaDataKey(ruleId: string): string {
    return `rule:meta:${ruleId}`;
  }

  genRuleActionJobId(ruleId: string): string {
    return `rule-action-${ruleId}-${crypto.randomUUID().substring(0, 8)}`;
  }

  async addRule(ruleId: string, data: Rule): Promise<void> {
    const condition = data.condition;
    const ruleJobId = this.getRuleJobId(ruleId);
    const metaData: RuleMetaData = {
      ruleId,
      name: data.name,
      userId: data.userId,
    };
    const redisMetaDataKey = this.getMetaDataKey(ruleId);
    await this.redisService.set(redisMetaDataKey, metaData);
    // 1. THRESHOLD RULE: Save directly to Redis Key/Hash
    if (condition.type === RuleConditionTypeEnum.THRESHOLD) {
      const key = `threshold-${condition.deviceId}-${condition.scope}-${condition.metricName}`;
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
    await this.ruleQueue.upsertJobScheduler(
      this.getScheduleJobId(ruleId),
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
   * @description analize time range condition of the rule action
   * @returns return true if satisfy the condition, otherwise return false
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

  async addRuleAction(
    ruleId: string,
    executionOrder: number,
    totalActionNumber: number,
    firstAction?: RuleActionType,
  ): Promise<void> {
    const action =
      firstAction || ((await this.ruleService.getActionByRuleIdAndOrder(ruleId, executionOrder)) as RuleActionType);
    if (executionOrder === 0) {
      const metaDataKey = this.getMetaDataKey(ruleId);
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
          canContinue = await this.telemetryService.compareWithValue(
            subCondition.deviceId,
            subCondition.metricName,
            subCondition.operator,
            subCondition.value,
          );
        } else {
          canContinue = await this.attributeService.compareWithValue(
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
    const jobId = this.genRuleActionJobId(ruleId);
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
    await this.redisService.redisClient.hset(this.getRuleJobId(ruleId), { [jobId]: hsetData });
    await this.ruleActionQueue.add(QueueNameEnum.RULE_ACTION, payload, jobOptions);
  }

  async removeRule(ruleId: string, data?: Rule): Promise<void> {
    const metaDataKey = this.getMetaDataKey(ruleId);
    await this.redisService.del(metaDataKey);
    const jobId = this.getRuleJobId(ruleId);
    const actionJobIds = await this.redisService.redisClient.hgetall(jobId);
    for (const actionJobId of Object.keys(actionJobIds)) {
      await this.ruleQueue.remove(actionJobId);
    }
    await this.ruleQueue.remove(jobId);
    await this.ruleQueue.removeJobScheduler(this.getScheduleJobId(ruleId));
    await this.redisService.del(jobId);
    if (data && data.condition.type === RuleConditionTypeEnum.THRESHOLD) {
      const condition = data.condition;
      const key = `threshold-${condition.deviceId}-${condition.scope}-${condition.metricName}`;
      await this.redisService.del(key);
    }
  }

  async onModuleDestroy() {
    await this.ruleQueue.close();
    await this.ruleActionQueue.close();
  }
}
