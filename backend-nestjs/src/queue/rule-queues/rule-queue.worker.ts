import { AttributeService } from '@/attributes/attribute.service';
import { EmailService } from '@/email/email.service';
import { THRESHOLD_WARNING_EMAIL_TEMPLATE } from '@/email/templates/threshold-warning.template';
import { RuleActionType } from '@/rules/constants/rule-action.data';
import {
  ChannelNofityEnum,
  QueuedActionRule,
  QueuedRule,
  RuleActionTypeEnum,
} from '@/rules/constants/rule.data';
import { RuleService } from '@/rules/rule.service';
import { getBullMQConfig } from '@/shared/configs/redis.config';
import { TelemetryScopeEnum } from '@/shared/data/common.enum';
import { telemetryToAttributeScope } from '@/shared/utils/scope.mapper';
import { TelemetryService } from '@/telemetry/telemetry.service';
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job, Worker } from 'bullmq';
import {
  QUEUE_RULE_ACTION_KEY,
  QUEUE_RULE_KEY,
} from '../constants/rule-queue.data';
import { RuleQueueService } from './rule-queue.service';

@Injectable()
export class RuleQueueWorker implements OnModuleInit, OnModuleDestroy {
  private ruleWorker!: Worker;
  private ruleActionWorker!: Worker;
  private readonly logger = new Logger(RuleQueueWorker.name);

  constructor(
    private configService: ConfigService,
    private ruleService: RuleService,
    private ruleQueueService: RuleQueueService,
    private telemetryService: TelemetryService,
    private attributeService: AttributeService,
    private emailService: EmailService,
  ) {}

  onModuleInit() {
    // rule worker
    this.ruleWorker = new Worker(
      QUEUE_RULE_KEY,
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
      QUEUE_RULE_ACTION_KEY,
      async (job: Job<QueuedActionRule>) => {
        this.logger.log(`Triggering Rule Job: ${job.name}`);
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
    await this.ruleQueueService.addRuleAction(
      job.data.ruleId,
      1,
      job.data.totalActionNumber,
    );
  }

  async handeRuleActionExecution(job: Job<QueuedActionRule>): Promise<void> {
    const { ruleId, executingActionOrder } = job.data;
    const action = (await this.ruleService.getActionByRuleIdAndOrder(
      ruleId,
      executingActionOrder,
    )) as RuleActionType;
    if (action.actionType === RuleActionTypeEnum.SET_DATA) {
      if (action.actionConfig.scope === TelemetryScopeEnum.TELEMETRY) {
        const actionConfig = action.actionConfig;
        await this.telemetryService.saveSingleData(
          actionConfig.deviceId,
          actionConfig.metricName,
          actionConfig.value,
        );
      } else {
        const actionConfig = action.actionConfig;
        await this.attributeService.saveSingleData(
          actionConfig.deviceId,
          telemetryToAttributeScope(actionConfig.scope),
          actionConfig.metricName,
          actionConfig.value,
        );
      }
      // TODO: notify to devices if needed
    } else if (action.actionType === RuleActionTypeEnum.NOTIFICATION) {
      if (action.actionConfig.channel === ChannelNofityEnum.EMAIL) {
        const rule = await this.ruleService.getRuleById(ruleId);
        if (!rule) {
          // maybe parent rule has been delete or disabled
          return;
        }
        const context = {
          ruleName: rule.name,
          content: action.actionConfig.content,
          timestamp: new Date(),
        };
        const html = this.emailService.renderTemplate(
          THRESHOLD_WARNING_EMAIL_TEMPLATE,
          context,
        );
        const subject = `[Notification] Rule "${rule.name}" Triggered`;
        await this.emailService.sendEmail(
          action.actionConfig.target,
          subject,
          html,
        );
      }
    }
    // case delay: has been delay at step add to queue => bypass
    // case none: bypass
    if (executingActionOrder >= job.data.totalActionNumber) return;
    await this.ruleQueueService.addRuleAction(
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
