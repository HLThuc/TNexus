import { RedisService } from '@/redis/redis.service';
import { RuleActionType } from '@/rules/constants/rule-action.data';
import { QueuedRule, QueuedRuleThreshold, RuleConditionTypeEnum, RuleMetaData } from '@/rules/constants/rule.data';
import { Rule } from '@/rules/entities/rule.entity';
import { RuleService } from '@/rules/rule.service';
import { bullMqRedisClient } from '@/shared/configs/redis.config';
import { ExceptionMessages, WEEKDAY_MAP } from '@/shared/data/common.constant';
import { RuleQueueSharedService } from '@/shared/rule-queue/rule-queue.shared.service';
import { getLocalTime } from '@/shared/utils/common.util';
import { Injectable, InternalServerErrorException, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { JobsOptions, Queue } from 'bullmq';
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
    private readonly ruleQueueSharedService: RuleQueueSharedService,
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

  async addRule(ruleId: string, data: Rule): Promise<void> {
    const condition = data.condition;
    const ruleJobId = this.ruleQueueSharedService.getRuleJobId(ruleId);
    const metaData: RuleMetaData = {
      ruleId,
      name: data.name,
      userId: data.userId,
    };
    const redisMetaDataKey = this.ruleQueueSharedService.getMetaDataKey(ruleId);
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
      this.ruleQueueSharedService.getScheduleJobId(ruleId),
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

  async addRuleAction(
    ruleId: string,
    executionOrder: number,
    totalActionNumber: number,
    firstAction?: RuleActionType,
  ): Promise<void> {
    return await this.ruleQueueSharedService.addRuleAction(ruleId, executionOrder, totalActionNumber, firstAction);
  }

  async removeRule(ruleId: string, data?: Rule): Promise<void> {
    return this.ruleQueueSharedService.removeRule(ruleId, data);
  }

  async onModuleDestroy() {
    await this.ruleQueue.close();
    await this.ruleActionQueue.close();
  }
}
