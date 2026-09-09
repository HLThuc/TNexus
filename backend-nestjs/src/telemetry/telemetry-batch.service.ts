import { RedisService } from '@/redis/redis.service';
import {
  Injectable,
  InternalServerErrorException,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DataSource } from 'typeorm/browser';
import { TelemetryQueueData } from './constants/telemetry.data';
import { DeviceLatestMetric } from './entities/device-latest-metric.entity';
import { Telemetry } from './entities/telemetry.entity';

@Injectable()
export class TelemetryBatchService implements OnModuleInit, OnModuleDestroy {
  private readonly TELEMETRY_REDIS_KEY = 'telemetry:queue';
  private logger = new Logger(TelemetryBatchService.name);
  private timer?: NodeJS.Timeout;
  private telemetryBatchSize: number = 500;
  constructor(
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(Telemetry)
    private readonly telemetryRepository: Repository<Telemetry>,
    @InjectRepository(DeviceLatestMetric)
    private readonly deviceLatestMetricRepository: Repository<DeviceLatestMetric>,
  ) {}

  onModuleInit() {
    this.telemetryBatchSize = this.configService.get<number>(
      'TELEMETRY_BATCH_SIZE',
      500,
    );
    const intervalSec = this.configService.get<number>(
      'TELEMETRY_FLUSH_INTERVAL_SEC',
      5,
    );

    this.timer = setInterval(() => {
      this.flushTelemetryBatch().catch((err) => {
        this.logger.error('Error occurred during telemetry batch flush', err);
      });
    }, intervalSec * 1000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async saveProcessedBatchData(
    records: Partial<Telemetry>[],
  ): Promise<void> {
    if (!records.length) return;
    const latestRecordsOnly = Object.values(
      records.reduce(
        (acc, item) => {
          const key = `${item.deviceId}_${item.metricName}`;
          if (
            !(key in acc) ||
            (key in acc &&
              acc[key]?.timestamp &&
              acc[key].timestamp < item.timestamp!)
          ) {
            acc[key] = item; // Override to get latest data
          }
          return acc;
        },
        {} as Record<string, Partial<Telemetry>>,
      ),
    );

    await this.dataSource.transaction(async (manager) => {
      await manager.insert(Telemetry, records);
      // await manager.upsert(DeviceLatestMetric, latestRecordsOnly, ['deviceId', 'metricName']);
      await manager
        .createQueryBuilder()
        .insert()
        .into(DeviceLatestMetric)
        .values(latestRecordsOnly)
        .orUpdate(
          [
            'timestamp',
            'val_int',
            'val_double',
            'val_string',
            'val_boolean',
            'val_json',
            'deleted_at',
          ],
          ['device_id', 'metric_name'],
          {
            overwriteCondition: {
              // only override if this metric name has not deleted or data is newer than deleted time
              where: `
                EXCLUDED.timestamp > device_latest_metrics.timestamp 
                AND (
                  device_latest_metrics.deleted_at IS NULL 
                  OR EXCLUDED.timestamp > device_latest_metrics.deleted_at
                )
              `,
            },
          },
        )
        .execute();
    });
  }

  /**
   * @description save telemetry data to redis queue
   * @param data record of saving data
   * @returns number
   */
  async saveData(data: TelemetryQueueData): Promise<void> {
    const len = await this.redisService.rpush(this.TELEMETRY_REDIS_KEY, data);
    if (!len) {
      throw new InternalServerErrorException(
        'System busy, failed to buffer data',
      );
    } else if (len >= this.telemetryBatchSize) {
      // not using await to improve response time
      this.flushTelemetryBatch().catch((err) => {
        this.logger.error('Background batch flush failed', err);
      });
    }
  }

  async flushTelemetryBatch(): Promise<void> {
    const rawData = await this.redisService.lget(this.TELEMETRY_REDIS_KEY);
    if (rawData.length === 0) return;
    const records: Partial<Telemetry>[] = [];
    try {
      rawData.forEach((data) => {
        const parsedData = JSON.parse(data) as TelemetryQueueData;
        for (const [key, value] of Object.entries(parsedData.data)) {
          if (value === null || value === undefined) continue;
          const record: Partial<Telemetry> = {
            timestamp: parsedData.timestamp,
            deviceId: parsedData.deviceId,
            metricName: key,
          };
          const valueType = typeof value;
          if (valueType === 'number') {
            if (Number.isInteger(value)) {
              record.valInt = value as number;
            } else {
              record.valDouble = value as number;
            }
          } else if (valueType === 'boolean') {
            record.valBoolean = value as boolean;
          } else if (valueType === 'string') {
            record.valString = value as string;
          } else if (valueType === 'object') {
            record.valJson = value as Record<string, any>;
          }
          records.push(record);
        }
      });
      if (records.length > 0) {
        await this.saveProcessedBatchData(records);
        this.logger.log(
          ` Successfully processed batch of ${records.length} telemetry.`,
        );
      }
    } catch (error) {
      this.logger.error('Error processing telemetry batch from Redis', error);
    }
  }

  /**
   * delete deleted data in device_latest_metric tables every day at 3 am
   */
  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async handlePurgeDeletedLatestMetrics(): Promise<void> {
    const PURGE_THRESHOLD_DAYS = 7; // Soft-deleted 7 days ago.
    const thresholdDate = new Date();
    thresholdDate.setDate(thresholdDate.getDate() - PURGE_THRESHOLD_DAYS);

    // Hard delete from DB
    const result = await this.deviceLatestMetricRepository
      .createQueryBuilder()
      .delete()
      .from(DeviceLatestMetric)
      .where('deleted_at IS NOT NULL')
      .andWhere('deleted_at <= :thresholdDate', { thresholdDate })
      .execute();

    if (result.affected) {
      this.logger.log(
        `Purged ${result.affected} soft-deleted metrics from device_latest_metrics.`,
      );
    }
  }
}
