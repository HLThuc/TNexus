import { RuleAction } from '@/rules/entities/rule-action.entity';
import { QueuedRule } from '@/rules/rule.data';
import { RuleService } from '@/rules/rule.service';
import { getBullMQConfig } from '@/shared/configs/redis.config';
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job, Worker } from 'bullmq';
import { QUEUE_RULE_ACTION_KEY, QUEUE_RULE_KEY } from './rule-queue.data';

@Injectable()
export class RuleQueueWorker implements OnModuleInit, OnModuleDestroy {
  private ruleWorker!: Worker;
  private ruleActionWorker!: Worker;
  private readonly logger = new Logger(RuleQueueWorker.name);

  constructor(
    private configService: ConfigService,
    private ruleService: RuleService,
  ) {}

  onModuleInit() {
    this.ruleWorker = new Worker(
      QUEUE_RULE_KEY,
      async (job: Job) => {
        this.logger.log(`Triggering Rule Job: ${job.name}`);
        await this.handeRuleExecution(job);
      },
      {
        connection: getBullMQConfig(this.configService),
      },
    );
    this.ruleActionWorker = new Worker(
      QUEUE_RULE_ACTION_KEY,
      async (job: Job) => {
        this.logger.log(`Triggering Rule Job: ${job.name}`);
        await this.handeRuleExecution(job);
      },
      {
        connection: getBullMQConfig(this.configService),
      },
    );

    this.ruleWorker.on('failed', (job, err) => {
      this.logger.error(`Rule Job ${job?.id} failed:`, err.message);
    });
    this.ruleActionWorker.on('failed', (job, err) => {
      this.logger.error(`Rule Job ${job?.id} failed:`, err.message);
    });
  }

  async handeRuleExecution(job: Job<QueuedRule>): Promise<void> {
    const executingActionOrder = job.data.executingActionOrder;
    const rule = await this.ruleService.getRuleById(job.data.ruleId);
    if (executingActionOrder >= rule.ruleActions.length) return;
    await this.handeRuleAction(rule.id, rule.ruleActions[executingActionOrder]);
    await job.updateData({
      ...job.data,
      executingActionOrder: executingActionOrder + 1,
    });
  }

  async handeRuleAction(ruleId: string, action: RuleAction): Promise<void> {}

  async onModuleDestroy() {
    await this.ruleWorker.close();
    await this.ruleActionWorker.close();
  }
}
