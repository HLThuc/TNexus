import { AttributeService } from '@/attributes/attribute.service';
import { AttributeScopeEnum, SaveAttributeType } from '@/attributes/constants/attribute.data';
import { RuleQueueService } from '@/queue/rule-queues/rule-queue.service';
import { RedisService } from '@/redis/redis.service';
import { RuleActionType } from '@/rules/constants/rule-action.data';
import { ChannelNofityEnum, QueuedActionRule, QueuedRule, RuleActionTypeEnum } from '@/rules/constants/rule.data';
import { RuleService } from '@/rules/rule.service';
import { bullMqRedisClient } from '@/shared/configs/redis.config';
import { TelemetryScopeEnum } from '@/shared/data/common.enum';
import { EmailTemplateTypeEnum, EmailThresholdWarning } from '@/shared/email/constants/email.data';
import { sendEmail } from '@/shared/email/email.util';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { telemetryToAttributeScope } from '@/shared/utils/scope.mapper';
import { SaveTelemetryType } from '@/telemetry/constants/telemetry.data';
import { TelemetryService } from '@/telemetry/telemetry.service';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Cron } from '@nestjs/schedule';
import { Job, Worker } from 'bullmq';
import { QueueNameEnum } from '../../../queue/constants/rule-queue.data';

/**
 * Rule queue worker service that handles rule execution and action processing
 *
 * This worker processes two types of jobs:
 * 1. RULE - Main rule execution job
 * 2. RULE_ACTION - Individual action execution within a rule
 */
@Injectable()
export class RuleQueueWorker implements OnModuleInit, OnModuleDestroy {
  private ruleWorker!: Worker;
  private ruleActionWorker!: Worker;
  private readonly logger = new Logger(RuleQueueWorker.name);

  constructor(
    private readonly eventEmitter: EventEmitter2,
    private readonly redisService: RedisService,
    private readonly telemetryService: TelemetryService,
    private readonly attributeService: AttributeService,
    private readonly ruleQueueService: RuleQueueService,
    private readonly ruleService: RuleService,
  ) {}

  /**
   * Initialize the workers when module is initialized
   * Creates two BullMQ workers:
   * - One for processing main rules (RULE queue)
   * - One for processing individual rule actions (RULE_ACTION queue)
   */
  onModuleInit() {
    // rule worker
    this.ruleWorker = new Worker(
      QueueNameEnum.RULE,
      async (job: Job<QueuedRule>) => {
        this.logger.log(`Triggering Rule Job: ${job.name}`);
        await this.handeRuleExecution(job);
      },
      {
        connection: bullMqRedisClient,
      },
    );

    // action rule worker
    this.ruleActionWorker = new Worker(
      QueueNameEnum.RULE_ACTION,
      async (job: Job<QueuedActionRule>) => {
        this.logger.log(`Triggering Rule Action Job: ${job.name}-${job.data.executingActionOrder}`);
        await this.handeRuleActionExecution(job);
      },
      {
        connection: bullMqRedisClient,
      },
    );

    // Handle errors for rule jobs
    this.ruleWorker.on('failed', (job, err) => {
      this.logger.error(`Rule Job ${job?.id} failed:`, err.message);
    });

    // Handle errors for action jobs
    this.ruleActionWorker.on('failed', (job, err) => {
      this.logger.error(`Rule action Job ${job?.id} failed:`, err.message);
    });
  }

  /**
   * Save telemetry data to the device
   * @param deviceId The ID of the device to save telemetry for
   * @param payload The telemetry data to save
   */
  private async saveTelemetry(deviceId: string, payload: SaveTelemetryType): Promise<void> {
    const url = `http://backend:3456/internal/telemetry/devices/${deviceId}`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorText = await response.text();
      this.logger.error(`Failed to save telemetry (${response.status}): ${errorText}`);
    }
  }

  /**
   * Save attribute data to the device
   * @param deviceId The ID of the device to save attribute for
   * @param scope The attribute scope (telemetry or attribute)
   * @param payload The attribute data to save
   */
  private async saveAttribute(deviceId: string, scope: AttributeScopeEnum, payload: SaveAttributeType): Promise<void> {
    const url = `http://backend:3456/internal/attributes/${scope}/devices/${deviceId}`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorText = await response.text();
      this.logger.error(`Failed to save attribute (${response.status}): ${errorText}`);
    }
  }

  /**
   * Scan Redis for keys matching a pattern
   * @param pattern The Redis key pattern to scan for
   */
  private scanAllKeys(pattern: string): Promise<string[]> {
    return new Promise((resolve, reject) => {
      const stream = this.redisService.redisClient.scanStream({ match: pattern, count: 100 });
      const allKeys: string[] = [];

      stream.on('data', (keys: string[]) => {
        allKeys.push(...keys);
      });

      stream.on('end', () => {
        resolve(allKeys);
      });

      stream.on('error', (err) => {
        reject(err);
      });
    });
  }

  /**
   * Cron job to clean up stale rules from Redis
   */
  @Cron('0 2 * * *')
  async cleanRules(): Promise<void> {
    const allKeys = await this.scanAllKeys(RedisKey.ruleMetadata('*'));
    const ruleIds: string[] = [];
    const removedIds: string[] = [];
    allKeys.forEach((key) => {
      ruleIds.push(key.split(':')[2]);
    });
    const record = await this.ruleService.getRuleRecord();
    for (const ruleId of ruleIds) {
      if (!record[ruleId]) {
        await this.ruleQueueService.removeRule(ruleId);
        this.logger.log(`clean redis cronjob: removed ruleId ${ruleId}`);
        removedIds.push(ruleId);
      }
    }
    this.logger.log(`clean redis cronjob done, all removed id: ${JSON.stringify(removedIds)}`);
  }

  /**
   * Handle execution of a main rule job
   * @param job The rule job to execute
   */
  async handeRuleExecution(job: Job<QueuedRule>): Promise<void> {
    if (job.data.disableRuleAtRun) {
      await this.ruleService.disableRule(job.data.ruleId);
    }
    await this.ruleQueueService.addRuleAction(
      this.telemetryService,
      this.attributeService,
      job.data.ruleId,
      0,
      job.data.totalActionNumber,
    );
  }

  /**
   * Handle execution of a rule action
   * @param job The rule action job to execute
   */
  async handeRuleActionExecution(job: Job<QueuedActionRule>): Promise<void> {
    const { ruleId, executingActionOrder } = job.data;
    const action = (await this.ruleService.getActionByRuleIdAndOrder(ruleId, executingActionOrder)) as RuleActionType;
    if (action.actionType === RuleActionTypeEnum.SET_DATA) {
      if (action.actionConfig.scope === TelemetryScopeEnum.TELEMETRY) {
        const actionConfig = action.actionConfig;
        const tlData: SaveTelemetryType = {
          data: { [actionConfig.metricName]: actionConfig.value },
        };
        await this.saveTelemetry(actionConfig.deviceId, tlData);
      } else {
        const actionConfig = action.actionConfig;
        const atData: SaveAttributeType = {
          data: { [actionConfig.metricName]: actionConfig.value },
        };
        await this.saveAttribute(actionConfig.deviceId, telemetryToAttributeScope(actionConfig.scope), atData);
      }
    } else if (action.actionType === RuleActionTypeEnum.NOTIFICATION) {
      if (action.actionConfig.channel === ChannelNofityEnum.EMAIL) {
        const rule = await this.ruleService.getRuleById(ruleId);
        if (!rule) {
          this.logger.error('cannot find parent rule');
          // maybe parent rule has been delete or disabled
          return;
        }
        const context = {
          ruleName: rule.name,
          content: action.actionConfig.content,
          timestamp: new Date(),
        };
        const emailData: EmailThresholdWarning = {
          subject: `[Notification] Rule "${rule.name}" Triggered`,
          templateContext: context,
          templateType: EmailTemplateTypeEnum.THRESHOLD_WARNING,
          to: action.actionConfig.target,
        };
        sendEmail(this.eventEmitter, emailData);
      }
    }
    // Clean up the job reference from Redis
    await this.redisService.redisClient.hdel(RedisKey.ruleJobId(ruleId), job.id!);

    // If this is the last action, don't schedule next action
    if (executingActionOrder >= job.data.totalActionNumber - 1) return;
    // Schedule next action in the rule
    await this.ruleQueueService.addRuleAction(
      this.telemetryService,
      this.attributeService,
      ruleId,
      executingActionOrder + 1,
      job.data.totalActionNumber,
    );
  }

  async onModuleDestroy() {
    await this.ruleWorker.close();
    await this.ruleActionWorker.close();
  }
}
