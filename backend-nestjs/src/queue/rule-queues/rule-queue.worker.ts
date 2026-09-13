import { AttributeService } from '@/attributes/attribute.service';
import { SaveAttributeType } from '@/attributes/constants/attribute.data';
import { EmailTemplateTypeEnum, EmailThresholdWarning } from '@/email/constants/email.data';
import { RedisService } from '@/redis/redis.service';
import { RuleActionType } from '@/rules/constants/rule-action.data';
import { ChannelNofityEnum, QueuedActionRule, QueuedRule, RuleActionTypeEnum } from '@/rules/constants/rule.data';
import { RuleService } from '@/rules/rule.service';
import { getBullMQConfig } from '@/shared/configs/redis.config';
import { TelemetryScopeEnum } from '@/shared/data/common.enum';
import { telemetryToAttributeScope } from '@/shared/utils/scope.mapper';
import { saveTelemetryType } from '@/telemetry/constants/telemetry.data';
import { TelemetryService } from '@/telemetry/telemetry.service';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job, Worker } from 'bullmq';
import { QueueNameEnum } from '../constants/rule-queue.data';
import { EmailQueueService } from '../email-queues/email-queue.service';
import { RuleQueueService } from './rule-queue.service';

@Injectable()
export class RuleQueueWorker implements OnModuleInit, OnModuleDestroy {
  private ruleWorker!: Worker;
  private ruleActionWorker!: Worker;
  private readonly logger = new Logger(RuleQueueWorker.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly ruleService: RuleService,
    private readonly ruleQueueService: RuleQueueService,
    private readonly telemetryService: TelemetryService,
    private readonly attributeService: AttributeService,
    private readonly emailQueueService: EmailQueueService,
    private readonly redisService: RedisService,
  ) {}

  onModuleInit() {
    // rule worker
    this.ruleWorker = new Worker(
      QueueNameEnum.RULE,
      async (job: Job<QueuedRule>) => {
        this.logger.log(`Triggering Rule Job: ${job.name}`);
        await this.handeRuleExecution(job);
      },
      {
        connection: getBullMQConfig(this.configService),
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
        connection: getBullMQConfig(this.configService),
      },
    );

    this.ruleWorker.on('failed', (job, err) => {
      this.logger.error(`Rule Job ${job?.id} failed:`, err.message);
    });
    this.ruleActionWorker.on('failed', (job, err) => {
      this.logger.error(`Rule action Job ${job?.id} failed:`, err.message);
    });
  }

  async handeRuleExecution(job: Job<QueuedRule>): Promise<void> {
    await this.ruleQueueService.addRuleAction(job.data.ruleId, 0, job.data.totalActionNumber);
  }

  async handeRuleActionExecution(job: Job<QueuedActionRule>): Promise<void> {
    const { ruleId, executingActionOrder } = job.data;
    const action = (await this.ruleService.getActionByRuleIdAndOrder(ruleId, executingActionOrder)) as RuleActionType;
    if (action.actionType === RuleActionTypeEnum.SET_DATA) {
      if (action.actionConfig.scope === TelemetryScopeEnum.TELEMETRY) {
        const actionConfig = action.actionConfig;
        const tlData: saveTelemetryType = {
          deviceId: actionConfig.deviceId,
          data: { [actionConfig.metricName]: actionConfig.value },
        };
        await this.telemetryService.saveData(tlData);
      } else {
        const actionConfig = action.actionConfig;
        const atData: SaveAttributeType = {
          deviceId: actionConfig.deviceId,
          scope: telemetryToAttributeScope(actionConfig.scope),
          data: { [actionConfig.metricName]: actionConfig.value },
        };
        await this.attributeService.saveAttribute(atData);
      }
      // TODO: notify to devices if needed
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
        await this.emailQueueService.addToQueue(emailData);
      }
    }
    // case delay: has been delay by queue => bypass
    // case none: bypass
    await this.redisService.redisClient.hdel(this.ruleQueueService.getRuleJobId(ruleId), job.id!);
    if (executingActionOrder >= job.data.totalActionNumber - 1) return;
    await this.ruleQueueService.addRuleAction(ruleId, executingActionOrder + 1, job.data.totalActionNumber);
  }

  async onModuleDestroy() {
    await this.ruleWorker.close();
    await this.ruleActionWorker.close();
  }
}
