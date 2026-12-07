import { AttributeScopeEnum, SaveAttributeType } from '@/attributes/constants/attribute.data';
import { EmailTemplateTypeEnum, EmailThresholdWarning } from '@/email/constants/email.data';
import { RedisService } from '@/redis/redis.service';
import { RuleActionType } from '@/rules/constants/rule-action.data';
import { ChannelNofityEnum, QueuedActionRule, QueuedRule, RuleActionTypeEnum } from '@/rules/constants/rule.data';
import { bullMqRedisClient } from '@/shared/configs/redis.config';
import { TelemetryScopeEnum } from '@/shared/data/common.enum';
import { RuleQueueSharedService } from '@/shared/rule-queue/rule-queue.shared.service';
import { sendEmail } from '@/shared/utils/email.util';
import { telemetryToAttributeScope } from '@/shared/utils/scope.mapper';
import { SaveTelemetryType } from '@/telemetry/constants/telemetry.data';
import { RuleWorkerService } from '@/worker/rules/rule.worker.service';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Job, Worker } from 'bullmq';
import { QueueNameEnum } from '../../../queue/constants/rule-queue.data';

@Injectable()
export class RuleQueueWorker implements OnModuleInit, OnModuleDestroy {
  private ruleWorker!: Worker;
  private ruleActionWorker!: Worker;
  private readonly logger = new Logger(RuleQueueWorker.name);

  constructor(
    private readonly ruleWorkerService: RuleWorkerService,
    private readonly ruleQueueSharedService: RuleQueueSharedService,
    private readonly eventEmitter: EventEmitter2,
    private readonly redisService: RedisService,
  ) {}

  onModuleInit() {
    // rule worker
    this.ruleWorker = new Worker(
      QueueNameEnum.RULE,
      async (job: Job<QueuedRule>) => {
        this.logger.log(`Triggering Rule Job: ${job.name}`);
        if (job.id === this.ruleQueueSharedService.cleanJobName) {
          await this.cleanRules();
          return;
        }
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

    this.ruleWorker.on('failed', (job, err) => {
      this.logger.error(`Rule Job ${job?.id} failed:`, err.message);
    });
    this.ruleActionWorker.on('failed', (job, err) => {
      this.logger.error(`Rule action Job ${job?.id} failed:`, err.message);
    });
  }

  private async saveTelemetry(deviceId: string, payload: SaveTelemetryType): Promise<void> {
    const url = `http://localhost:3000/internal/telemetry/devices/${deviceId}`;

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

  private async saveAttribute(deviceId: string, scope: AttributeScopeEnum, payload: SaveAttributeType): Promise<void> {
    const url = `http://localhost:3000/internal/attributes/${scope}/devices/${deviceId}`;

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

  private async cleanRules(): Promise<void> {
    const allKeys = await this.scanAllKeys('rule:meta:*');
    const ruleIds: string[] = [];
    const removedIds: string[] = [];
    allKeys.forEach((key) => {
      ruleIds.push(key.split(':')[2]);
    });
    const record = await this.ruleWorkerService.getRuleRecord();
    for (const ruleId of ruleIds) {
      if (!record[ruleId]) {
        await this.ruleQueueSharedService.removeRule(ruleId);
        this.logger.log(`clean redis cronjob: removed ruleId ${ruleId}`);
        removedIds.push(ruleId);
      }
    }
    this.logger.log(`clean redis cronjob done, all removed id: ${JSON.stringify(removedIds)}`);
  }

  async handeRuleExecution(job: Job<QueuedRule>): Promise<void> {
    if (job.data.disableRuleAtRun) {
      await this.ruleWorkerService.disableRule(job.data.ruleId);
    }
    await this.ruleQueueSharedService.addRuleAction(job.data.ruleId, 0, job.data.totalActionNumber);
  }

  async handeRuleActionExecution(job: Job<QueuedActionRule>): Promise<void> {
    const { ruleId, executingActionOrder } = job.data;
    const action = (await this.ruleWorkerService.getActionByRuleIdAndOrder(
      ruleId,
      executingActionOrder,
    )) as RuleActionType;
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
        const rule = await this.ruleWorkerService.getRuleById(ruleId);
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
    // case delay: has been delay by queue => bypass
    // case none: bypass
    await this.redisService.redisClient.hdel(this.ruleQueueSharedService.getRuleJobId(ruleId), job.id!);
    if (executingActionOrder >= job.data.totalActionNumber - 1) return;
    await this.ruleQueueSharedService.addRuleAction(ruleId, executingActionOrder + 1, job.data.totalActionNumber);
  }

  async onModuleDestroy() {
    await this.ruleWorker.close();
    await this.ruleActionWorker.close();
  }
}
