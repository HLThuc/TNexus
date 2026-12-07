import { RedisService } from '@/redis/redis.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { MetricDataType } from '@/shared/data/common.data';
import { DataTypeEnum } from '@/shared/data/common.enum';
import { getDataType, sleep, validateInstance } from '@/shared/utils/common.util';
import { TelemetryMetricObjType } from '@/telemetry/constants/telemetry.data';
import { TelemetryBufferDto } from '@/telemetry/dto/telemetry.dto';
import { DeviceLatestMetric } from '@/telemetry/entities/device-latest-metric.entity';
import { Telemetry } from '@/telemetry/entities/telemetry.entity';
import { Injectable, InternalServerErrorException, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm/browser';

@Injectable()
export class FlushTelemetryCron implements OnModuleInit, OnModuleDestroy {
  private readonly TELEMETRY_REDIS_KEY = 'telemetry:queue';
  private readonly TELEMETRY_COUNTER_KEY = 'telemetry:counter';
  private readonly FLUSH_TELEMTRY_CHANEL = 'flush-telemetry-chanel';
  private logger = new Logger(FlushTelemetryCron.name);
  private timer?: NodeJS.Timeout;
  private flushBatchSize: number = 500;
  private flushIntervalSecond: number = 5;
  private isFlushing: boolean = false;
  private flushRetryTime: number = 3;
  constructor(
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(DeviceLatestMetric)
    private readonly deviceLatestMetricRepository: Repository<DeviceLatestMetric>,
  ) {}

  async onModuleInit() {
    this.flushBatchSize = +this.configService.get<number>('TELEMETRY_BATCH_SIZE', 500);
    this.flushIntervalSecond = +this.configService.get<number>('TELEMETRY_FLUSH_INTERVAL_SEC', 30);
    this.flushRetryTime = +this.configService.get<number>('TELEMETRY_FLUSH_RETRY_TIME', 3);
    if (this.flushRetryTime <= 0) this.flushRetryTime = 1;
    this.timer = setInterval(() => {
      this.processTelemetryBatch().catch((err) => {
        this.logger.error('Error occurred during telemetry batch flush', err);
      });
    }, this.flushIntervalSecond * 1000);
    await this.redisService.redisClient.subscribe(this.FLUSH_TELEMTRY_CHANEL);
    this.redisService.redisClient.on('message', (channel, message) => {
      if (channel === this.FLUSH_TELEMTRY_CHANEL) {
        this.logger.log(`Received flush message: ${message}`);
        void (async () => {
          try {
            await this.processTelemetryBatch();
          } catch (error) {
            this.logger.error('Error flushing buffer upon signal:', error);
          }
        })();
      }
    });
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async saveProcessedBatchData(
    records: Partial<Telemetry>[],
    latestRecordsOnly: Partial<Telemetry>[],
  ): Promise<boolean> {
    if (!records.length) return true;
    let success = true;

    for (let i = 0; i < this.flushRetryTime; ++i) {
      try {
        await this.dataSource.transaction(async (manager) => {
          await manager
            .createQueryBuilder()
            .insert()
            .into(Telemetry)
            .values(records)
            .orIgnore() // ON CONFLICT DO NOTHING
            .execute();
          await manager
            .createQueryBuilder()
            .insert()
            .into(DeviceLatestMetric)
            .values(latestRecordsOnly)
            .orUpdate(
              ['timestamp', 'val_int', 'val_double', 'val_string', 'val_boolean', 'val_json', 'deleted_at'],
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
        return true;
      } catch (err) {
        const retryMsg = i && i < this.flushRetryTime + 1 ? `(retry after ${i} second) ` : '';
        this.logger.error(retryMsg + `error when flushing telemetry data to DB: ${err}`);
        if (i < this.flushRetryTime - 1) {
          await sleep(1000 * (i + 1));
        } else {
          success = false;
        }
      }
    }
    return success;
  }

  private getFromPipelineRes(
    results: [error: Error | null, result: unknown][] | null,
  ): [Partial<Telemetry>[], TelemetryMetricObjType] {
    if (!results || results.length === 0) {
      throw new InternalServerErrorException(ExceptionMessages.FLUSH_TELEMETRY_FAILED);
    }
    const records: Partial<Telemetry>[] = [];
    const deviceObj: TelemetryMetricObjType = {};
    try {
      for (const [err, rawData] of results) {
        if (err === null || rawData !== null) {
          const data = validateInstance(TelemetryBufferDto, rawData);
          const { deviceId, metricName, timestamp, value } = data;
          if (!deviceObj[deviceId]) deviceObj[deviceId] = {};
          const record: Partial<Telemetry> = {
            timestamp: new Date(timestamp),
            deviceId,
            metricName,
          };
          const parsedVal = JSON.parse(value) as MetricDataType;
          const dataType = getDataType(parsedVal);
          if (dataType === DataTypeEnum.INT && typeof parsedVal === 'number') record.valInt = parsedVal;
          else if (dataType === DataTypeEnum.DOUBLE && typeof parsedVal === 'number') record.valDouble = parsedVal;
          else if (dataType === DataTypeEnum.BOOLEAN && typeof parsedVal === 'boolean') record.valBoolean = parsedVal;
          else if (dataType === DataTypeEnum.STRING && typeof parsedVal === 'string') record.valString = parsedVal;
          else if (dataType === DataTypeEnum.JSON && typeof parsedVal === 'object') record.valJson = parsedVal;
          else if (dataType !== DataTypeEnum.NULL) {
            this.logger.error(`invalid data: ${value}, data type: ${typeof parsedVal}`);
            continue;
          }
          records.push(record);
        } else {
          this.logger.error(`get telemetry from redis failed with error1:${err}`);
        }
      }
      return [records, deviceObj];
    } catch (error) {
      this.logger.error('Error processing telemetry batch from Redis', error);
      return [[], {}];
    }
  }

  async flushTelemetryBatch(): Promise<void> {
    // set isFlushing to prevent race condition redis resource
    if (this.isFlushing) return;
    this.isFlushing = true;
    const tlKeys = await this.redisService.lget(this.TELEMETRY_REDIS_KEY, this.flushBatchSize);
    if (tlKeys.length === 0) {
      this.isFlushing = false;
      return;
    }
    const redisPipeline = this.redisService.redisClient.pipeline();
    tlKeys.forEach((tlKey) => {
      redisPipeline.hgetall(tlKey);
    });
    const results = await redisPipeline.exec();
    if (!results || !results.length) {
      this.logger.error('get telemetry from redis buffer has error');
      this.isFlushing = false;
      return;
    }
    const [records, DeviceObj] = this.getFromPipelineRes(results);
    const deletedDeviceObj: TelemetryMetricObjType = {};
    const deletedEntities = await this.deviceLatestMetricRepository
      .createQueryBuilder('dlm')
      .select(['dlm.deviceId', 'dlm.deletedAt', 'dlm.metricName'])
      .where('dlm.deviceId IN (:...deviceIds)', { deviceIds: Object.keys(DeviceObj) })
      .andWhere('dlm.deletedAt IS NOT NULL')
      .withDeleted()
      .getMany();
    deletedEntities.forEach((dlm) => {
      if (dlm.deletedAt) {
        if (!deletedDeviceObj[dlm.deviceId]) {
          deletedDeviceObj[dlm.deviceId] = {};
        }
        deletedDeviceObj[dlm.deviceId][dlm.metricName] = dlm.deletedAt;
      }
    });
    const filteredLatest: Record<string, Partial<Telemetry>> = {};
    const filtered: Partial<Telemetry>[] = [];
    const deviceIds: Record<string, boolean> = {};
    const dedupRc: Record<string, boolean> = {};
    for (const rc of records) {
      // make sure there data is not undefined
      if (!rc.deviceId || !rc.metricName || !rc.timestamp) {
        this.logger.error('logic bug, telemetry rc data is null');
        continue;
      }
      const time = new Date(rc.timestamp);
      // check whether rc has been deleted before by user
      if (deletedDeviceObj[rc.deviceId] && deletedDeviceObj[rc.deviceId][rc.metricName]) {
        const deletedDate = deletedDeviceObj[rc.deviceId][rc.metricName];
        const checkingDate = time;
        if (deletedDate >= checkingDate) {
          continue;
        }
      }
      const dedupKey = `${rc.deviceId}-${rc.metricName}-${time.getTime()}`;
      if (!dedupRc[dedupKey]) dedupRc[dedupKey] = true;
      else continue;
      filtered.push(rc);
      deviceIds[rc.deviceId] = true;
      const key = `${rc.deviceId}_${rc.metricName}`;
      // get newest data only and save to filteredLatestRecords
      if (
        !(key in filteredLatest) ||
        (key in filteredLatest && filteredLatest[key].timestamp && filteredLatest[key].timestamp < rc.timestamp)
      ) {
        filteredLatest[key] = rc; // Override to get latest data
      }
    }
    if (filtered.length > 0) {
      const flushSuccess = await this.saveProcessedBatchData(filtered, Object.values(filteredLatest));
      if (!flushSuccess) {
        // delete cache field limit
        Object.keys(deviceIds).forEach((deviceId) => redisPipeline.del(`tllm:${deviceId}`));
      }
      tlKeys.forEach((tlKey) => redisPipeline.del(tlKey));
      redisPipeline.decrby(this.TELEMETRY_COUNTER_KEY, tlKeys.length);
      await redisPipeline.exec();
      this.logger.log(`Complete processed batch of ${records.length} telemetry.`);
    }
    this.isFlushing = false;
  }

  async processTelemetryBatch(): Promise<void> {
    await this.flushTelemetryBatch();
    let len = await this.redisService.redisClient.get(this.TELEMETRY_COUNTER_KEY);
    while (len && Number(len) >= this.flushBatchSize) {
      await this.flushTelemetryBatch();
      len = await this.redisService.redisClient.get(this.TELEMETRY_COUNTER_KEY);
    }
  }
}
