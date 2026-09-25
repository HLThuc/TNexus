import { Attribute } from '@/attributes/entities/attribute.entity';
import { Device } from '@/devices/entities/device.entity';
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
  ) {}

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
  }
}
