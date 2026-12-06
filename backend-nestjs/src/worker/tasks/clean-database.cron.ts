import { Attribute } from '@/attributes/entities/attribute.entity';
import { Device } from '@/devices/entities/device.entity';
import { Event } from '@/events/entities/event.entity';
import { sleep } from '@/shared/utils/common.util';
import { DeviceLatestMetric } from '@/telemetry/entities/device-latest-metric.entity';
import { User } from '@/users/entities/user.entity';
import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

@Injectable()
export class CleanDatabaseCron {
  private readonly logger = new Logger(CleanDatabaseCron.name);
  constructor(
    @InjectRepository(DeviceLatestMetric)
    private readonly deviceLatestMetricRepository: Repository<DeviceLatestMetric>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Device)
    private readonly deviceRepository: Repository<Device>,
    @InjectRepository(Attribute)
    private readonly attributeRepository: Repository<Attribute>,
    @InjectRepository(Event)
    private readonly eventRepository: Repository<Event>,
  ) {}

  async cleanEvents() {
    const PURGE_THRESHOLD_DAYS = 14;
    const BATCH_SIZE = 2000;
    const MAX_ITERATIONS = 1000; // safety cap
    const thresholdDate = new Date();
    thresholdDate.setDate(thresholdDate.getDate() - PURGE_THRESHOLD_DAYS);

    let totalDeleted = 0;
    let affected = 0;
    let iteration = 0;

    do {
      if (++iteration > MAX_ITERATIONS) {
        this.logger.error(`cleanEvents exceeded max iterations (${MAX_ITERATIONS}), aborting`);
        break;
      }

      const result = await this.eventRepository
        .createQueryBuilder()
        .delete()
        .from(Event)
        .where(
          `id IN (
          SELECT id FROM events
          WHERE timestamp < :thresholdDate
          ORDER BY timestamp ASC
          LIMIT ${BATCH_SIZE}
        )`,
          { thresholdDate },
        )
        .execute();

      affected = result.affected || 0;
      totalDeleted += affected;

      if (affected > 0) {
        await sleep(100);
      }
    } while (affected > 0);

    if (totalDeleted > 0) {
      this.logger.log(`Purged total ${totalDeleted} events from events in batches.`);
    }
  }

  async cleanDeviceLatestMetric() {
    const PURGE_THRESHOLD_DAYS = 30; // Soft-deleted 30 days ago.
    const thresholdDate = new Date();
    thresholdDate.setDate(thresholdDate.getDate() - PURGE_THRESHOLD_DAYS);

    // Hard delete from DB
    const result = await this.deviceLatestMetricRepository
      .createQueryBuilder()
      .delete()
      .from(DeviceLatestMetric)
      .where('deleted_at IS NOT NULL')
      .andWhere('deleted_at < :thresholdDate', { thresholdDate })
      .execute();

    if (result.affected) {
      this.logger.log(`Purged ${result.affected} soft-deleted metrics from device_latest_metrics.`);
    }
  }

  async cleanUsers() {
    const PURGE_THRESHOLD_DAYS = 30; // Soft-deleted 30 days ago.
    const thresholdDate = new Date();
    thresholdDate.setDate(thresholdDate.getDate() - PURGE_THRESHOLD_DAYS);
    const result = await this.userRepository
      .createQueryBuilder()
      .delete()
      .from(User)
      .where('deleted_at IS NOT NULL')
      .andWhere('deleted_at < :thresholdDate', { thresholdDate })
      .execute();

    if (result.affected) {
      this.logger.log(`Purged ${result.affected} soft-deleted user from users.`);
    }
  }

  async cleanDevices() {
    const PURGE_THRESHOLD_DAYS = 7; // Soft-deleted 7 days ago.
    const thresholdDate = new Date();
    thresholdDate.setDate(thresholdDate.getDate() - PURGE_THRESHOLD_DAYS);
    const result = await this.deviceRepository
      .createQueryBuilder()
      .delete()
      .from(Device)
      .where('deleted_at IS NOT NULL')
      .andWhere('deleted_at < :thresholdDate', { thresholdDate })
      .execute();

    if (result.affected) {
      this.logger.log(`Purged ${result.affected} soft-deleted device from devices.`);
    }
  }

  async cleanAttributes() {
    const PURGE_THRESHOLD_HOURS = 1; // Soft-deleted 1 hour ago.
    const thresholdHour = new Date();
    thresholdHour.setHours(thresholdHour.getHours() - PURGE_THRESHOLD_HOURS);
    const result = await this.attributeRepository
      .createQueryBuilder()
      .delete()
      .from(Attribute)
      .where('deleted_at IS NOT NULL')
      .andWhere('deleted_at < :thresholdHour', { thresholdHour })
      .execute();

    if (result.affected) {
      this.logger.log(`Purged ${result.affected} soft-deleted metrics from attributes.`);
    }
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async cleanDbAt3am(): Promise<void> {
    await this.cleanDeviceLatestMetric();
    await this.cleanUsers();
    await this.cleanDevices();
    await this.cleanAttributes();
    await this.cleanEvents();
  }
}
