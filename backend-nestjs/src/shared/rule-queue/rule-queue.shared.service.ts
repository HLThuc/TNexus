import { AttributeService } from '@/attributes/attribute.service';
import { EventStatusEnum, EventTypeEnum } from '@/events/constants/event.data';
import { QueueNameEnum } from '@/queue/constants/rule-queue.data';
import { RedisService } from '@/redis/redis.service';
import { RuleActionType } from '@/rules/constants/rule-action.data';
import {
  QueuedActionRule,
  RuleActionTypeEnum,
  RuleConditionTypeEnum,
  SubConditionTypeEnum,
} from '@/rules/constants/rule.data';
import { RuleMetaDto } from '@/rules/dto/rule.dto';
import { Rule } from '@/rules/entities/rule.entity';
import { RuleService } from '@/rules/rule.service';
import { TelemetryScopeEnum } from '@/shared/data/common.enum';
import { validateInstance } from '@/shared/utils/common.util';
import { EventUtil } from '@/shared/utils/event.util';
import { telemetryToAttributeScope } from '@/shared/utils/scope.mapper';
import { TelemetryService } from '@/telemetry/telemetry.service';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { JobsOptions, Queue } from 'bullmq';
import { bullMqRedisClient } from '../configs/redis.config';
import { RedisKey } from '../utils/redis-key.util';

/**
 * @description Shared service for managing rule execution queues
 * This service handles the queuing and processing of rules and their actions,
 * including time range conditions, threshold checks, and job management.
 */
@Injectable()
export class RuleQueueSharedService implements OnModuleInit, OnModuleDestroy {
  private logger = new Logger(RuleQueueSharedService.name);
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

  /**
   * @description Initialize the queues when module is initialized
   */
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
   * @description Get the rule queue instance
   * @returns The rule queue instance
   */
  get getRuleQueue(): Queue {
    return this.ruleQueue;
  }

  /**
   * @description Get the rule action queue instance
   * @returns The rule action queue instance
   */
  get getRuleActionQueue(): Queue {
    return this.ruleActionQueue;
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
      const key = `threshold-${condition.deviceId}-${condition.scope}-${condition.metricName}`;
      await this.redisService.del(key);
    }
  }
}
