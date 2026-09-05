import { RedisService } from '@/redis/redis.service';
import {
  QueuedRule,
  QueuedRuleThreshold,
  RuleConditionTypeEnum,
  RuleThresholdType,
} from '@/rules/rule.data';
import { getBullMQConfig } from '@/shared/configs/redis.config';
import { WEEKDAY_MAP } from '@/shared/data/common.constant';
import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobsOptions, Queue } from 'bullmq';
import { QUEUE_RULE_ACTION_KEY, QUEUE_RULE_KEY } from './rule-queue.data';

@Injectable()
export class RuleQueueService implements OnModuleInit, OnModuleDestroy {
  private ruleQueue!: Queue;
  private ruleActionQueue!: Queue;

  constructor(
    private configService: ConfigService,
    private redisService: RedisService,
  ) {}

  onModuleInit() {
    this.ruleQueue = new Queue(QUEUE_RULE_KEY, {
      connection: getBullMQConfig(this.configService),
    });
    this.ruleActionQueue = new Queue(QUEUE_RULE_ACTION_KEY, {
      connection: getBullMQConfig(this.configService),
    });
  }

  async addRule(ruleId: string, data: RuleThresholdType): Promise<void> {
    const condition = data.condition;

    // 1. THRESHOLD RULE: Save directly to Redis Key/Hash
    if (condition.type === RuleConditionTypeEnum.THRESHOLD) {
      const key = `threshold-${condition.deviceId}-${condition.scope}-${condition.metricName}`;
      const queuedData: QueuedRuleThreshold = {
        value: condition.value,
        operator: condition.operator,
        lastRun: null,
        ruleId: ruleId,
      };
      await this.redisService.set(key, queuedData);
      return;
    }
    const delayRaw = condition.startTime.getTime() - Date.now();
    const delay = delayRaw < 0 ? 0 : delayRaw;
    const payload: QueuedRule = {
      ruleId: ruleId,
      executingActionOrder: -1,
    };
    const jobOptions: JobsOptions = {
      jobId: `rule:${ruleId}`,
      delay,
      removeOnComplete: true,
    };

    // 2. ONCE RULE: Delayed Job
    if (condition.type === RuleConditionTypeEnum.ONCE) {
      await this.ruleQueue.add(`rule:${ruleId}`, payload, jobOptions);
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
      `rule:${ruleId}`,
      {
        pattern: cronPattern,
        tz: 'UTC',
        startDate: date,
      },
      {
        name: `rule:${ruleId}`,
        data: payload,
        opts: { removeOnComplete: true },
      },
    );
  }

  async removeRule(ruleId: string, data: RuleThresholdType): Promise<void> {
    const jobId = `rule:${ruleId}`;
    await this.ruleQueue.remove(jobId);
    await this.ruleQueue.removeJobScheduler(jobId);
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
