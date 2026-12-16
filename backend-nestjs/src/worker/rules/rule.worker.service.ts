import { RedisService } from '@/redis/redis.service';
import { Rule } from '@/rules/entities/rule.entity';
import { RuleCreatedEvent } from '@/rules/events/rule-created.event';
import { RuleDeletedEvent } from '@/rules/events/rule-deleted.event';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

@Injectable()
export class RuleWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RuleWorkerService.name);
  private flushAndRecreCb = () => this.flushAllAndRecreate();
  constructor(
    @InjectRepository(Rule)
    private readonly ruleRepository: Repository<Rule>,
    private readonly eventEmitter: EventEmitter2,
    private readonly redisService: RedisService,
  ) {}

  async onModuleInit() {
    await this.redisService.subscribeOnReadyEvent('common', this.flushAndRecreCb);
  }

  onModuleDestroy() {
    this.redisService.unsubscribeOnReadyEvent('common', this.flushAndRecreCb);
  }

  /**
   * Reloads all active rules from database to Redis on startup
   */
  private async flushAllAndRecreate() {
    const totalRules = await this.ruleRepository.count({
      where: { isActive: true },
    });
    if (totalRules === 0) {
      this.logger.log('No active rules found to sync on startup.');
      return;
    }
    let successCount = 0;
    let failCount = 0;

    for (let i = 0; i < totalRules; i += 200) {
      const activeRules = await this.ruleRepository.find({
        where: { isActive: true },
        take: 200,
        ...(i && { skip: i }),
        order: { id: 'ASC' },
      });
      for (const rule of activeRules) {
        try {
          await this.eventEmitter.emitAsync(RuleDeletedEvent.EVENT, new RuleDeletedEvent(rule));
          await this.eventEmitter.emitAsync(RuleCreatedEvent.EVENT, new RuleCreatedEvent(rule));

          successCount++;
          this.logger.log(`[${successCount}/${totalRules}] Loaded rule: ${rule.id}`);
        } catch (error) {
          failCount++;
          const errorMessage = error instanceof Error ? error.stack : String(error);
          this.logger.error(`[X] Failed to load rule ${rule.id}:`, errorMessage);
        }
      }
    }

    this.logger.log(`Startup sync finished! Success: ${successCount}, Failed: ${failCount}`);
  }
}
