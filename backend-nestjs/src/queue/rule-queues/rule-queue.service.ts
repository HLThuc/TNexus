import { AttributeService } from '@/attributes/attribute.service';
import { RedisService } from '@/redis/redis.service';
import { RuleActionType } from '@/rules/constants/rule-action.data';
import {
  QueuedActionRule,
  QueuedRule,
  QueuedRuleThreshold,
  RuleActionTypeEnum,
  RuleConditionTypeEnum,
  RuleType,
  SubConditionTypeEnum,
} from '@/rules/constants/rule.data';
import { RuleService } from '@/rules/rule.service';
import { getBullMQConfig } from '@/shared/configs/redis.config';
import { WEEKDAY_MAP } from '@/shared/data/common.constant';
import { TelemetryScopeEnum } from '@/shared/data/common.enum';
import { telemetryToAttributeScope } from '@/shared/utils/scope.mapper';
import { TelemetryService } from '@/telemetry/telemetry.service';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobsOptions, Queue } from 'bullmq';
import { QUEUE_RULE_ACTION_KEY, QUEUE_RULE_KEY } from '../constants/rule-queue.data';

@Injectable()
export class RuleQueueService implements OnModuleInit, OnModuleDestroy {
  private logger = new Logger(RuleQueueService.name);
  private ruleQueue!: Queue;
  private ruleActionQueue!: Queue;

  constructor(
    private configService: ConfigService,
    private redisService: RedisService,
    private ruleService: RuleService,
    private telemetryService: TelemetryService,
    private attributeService: AttributeService,
  ) {}

  onModuleInit() {
    this.ruleQueue = new Queue(QUEUE_RULE_KEY, {
      connection: getBullMQConfig(this.configService),
    });
    this.ruleActionQueue = new Queue(QUEUE_RULE_ACTION_KEY, {
      connection: getBullMQConfig(this.configService),
    });
  }

  getRuleJobId(ruleId: string): string {
    return `rule-${ruleId}`;
  }

  genRuleActionJobId(ruleId: string): string {
    return `rule-action-${ruleId}-${crypto.randomUUID().substring(0, 8)}`;
  }

  async addRule(ruleId: string, data: RuleType): Promise<void> {
    const condition = data.condition;
    const ruleJobId = this.getRuleJobId(ruleId);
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
    const delayRaw = condition.startTime.getTime() - Date.now();
    const delay = delayRaw < 0 ? 0 : delayRaw;
    const payload: QueuedRule = {
      ruleId: ruleId,
      totalActionNumber: totalActionNUmber,
    };
    const jobOptions: JobsOptions = {
      jobId: ruleJobId,
      delay,
      removeOnComplete: true,
    };

    // 2. ONCE RULE: Delayed Job
    if (condition.type === RuleConditionTypeEnum.ONCE) {
      await this.ruleQueue.add(ruleJobId, payload, jobOptions);
      return;
    }
    const date = condition.startTime;
    const minutes = date.getUTCMinutes();
    const hours = date.getUTCHours();
    let cronPattern = '';

    // 3. REPEATABLE SCHEDULES: Cron Job Scheduler
    if (condition.type === RuleConditionTypeEnum.SCHEDULE_DAILY) {
      cronPattern = `${minutes} ${hours} * * *`;
    } else if (condition.type === RuleConditionTypeEnum.SCHEDULE_WEEKLY) {
      const cronDays = condition.days.map((day) => WEEKDAY_MAP[day]).join(',');
      cronPattern = `${minutes} ${hours} * * ${cronDays}`;
    } else if (condition.type === RuleConditionTypeEnum.SCHEDULE_MOONTHLY) {
      const cronDays = condition.days.join(',');
      cronPattern = `${minutes} ${hours} ${cronDays} * *`;
    }
    await this.ruleQueue.upsertJobScheduler(
      ruleJobId,
      {
        pattern: cronPattern,
        tz: 'UTC',
        startDate: date,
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
    const now = new Date();
    const fromTime = new Date(now.getTime() - tzOffset * 60_000); // offset
    const toTime = fromTime;
    const refNumOfFrom = hourFrom * 60 + minuteFrom;
    const refNumOfTo = hourTo * 60 + minuteTo;
    fromTime.setHours(hourFrom);
    fromTime.setMinutes(minuteFrom);
    toTime.setHours(hourTo);
    toTime.setMinutes(minuteTo);
    // If the "time from" is later than the "time to," it means the "time to" falls on the following day.
    if (refNumOfFrom > refNumOfTo) {
      toTime.setDate(toTime.getDate() + 1);
    }
    if (fromTime <= now && now <= toTime) return true;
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
    const subCondition = action.subCondition;
    // check sub condition, bypass remain action if not satisfy
    if (subCondition) {
      if (subCondition.type === SubConditionTypeEnum.THRESHOLD) {
        let canContinue = false;
        if (subCondition.scope === TelemetryScopeEnum.TELEMETRY) {
          canContinue = await this.telemetryService.checkThreshold(
            subCondition.deviceId,
            subCondition.metricName,
            subCondition.operator,
            subCondition.value,
          );
        } else {
          canContinue = await this.attributeService.checkThreshold(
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
      ruleActionId: action.id,
    });
    await this.redisService.redisClient.hset(this.getRuleJobId(ruleId), { [jobId]: hsetData });
    await this.ruleActionQueue.add(QUEUE_RULE_ACTION_KEY, payload, jobOptions);
  }

  async removeRule(ruleId: string, data: RuleType): Promise<void> {
    const jobId = this.getRuleJobId(ruleId);
    const actionJobIds = await this.redisService.redisClient.hgetall(jobId);
    for (const actionJobId of Object.keys(actionJobIds)) {
      await this.ruleQueue.remove(actionJobId);
    }
    await this.ruleQueue.remove(jobId);
    await this.ruleQueue.removeJobScheduler(jobId);
    await this.redisService.del(jobId);
    if (data.condition.type === RuleConditionTypeEnum.THRESHOLD) {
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
