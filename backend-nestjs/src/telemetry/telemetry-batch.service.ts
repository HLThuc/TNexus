import { RedisService } from '@/redis/redis.service';
import { DataTypeEnum, OrderByEnum } from '@/shared/data/common.enum';
import { getDataType, parseDataType } from '@/shared/utils/common.util';
import { Injectable, InternalServerErrorException, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm/browser';
import type {
  DeviceLatestMetricRawType,
  ParsedTelemetryResult,
  TelemetryEntity,
  TelemetryMetricObjType,
} from './constants/telemetry.data';
import { TelemetryBodyData } from './constants/telemetry.data';
import { TelemetryHistoryData } from './dto/telemetry.dto';
import { DeviceLatestMetric } from './entities/device-latest-metric.entity';
import { Telemetry } from './entities/telemetry.entity';

@Injectable()
export class TelemetryBatchService implements OnModuleInit, OnModuleDestroy {
  private readonly TELEMETRY_REDIS_KEY = 'telemetry:queue';
  private logger = new Logger(TelemetryBatchService.name);
  private timer?: NodeJS.Timeout;
  private flushBatchSize: number = 500;
  private maxBatchSize: number = 2500;
  private flushIntervalSecond: number = 5;
  private isFlushing: boolean = false;
  private currentBufferLength: number = 0;
  private flushRetryTime: number = 0;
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

    this.maxBatchSize = this.flushBatchSize * 5;

    this.timer = setInterval(() => {
      this.flushTelemetryBatch().catch((err) => {
        this.logger.error('Error occurred during telemetry batch flush', err);
      });
    }, this.flushIntervalSecond * 1000);

    try {
      // prettier-ignore
      await this.redisService.redisClient.call(
        'FT.CREATE',
        'idx:telemetry',
        'ON', 'HASH',
        'PREFIX', '1', 'tlqueue:',
        'SCHEMA',
        'deviceId', 'TAG',
        'metricName', 'TAG',
        'status', 'TAG',
        'timestamp', 'NUMERIC'
      );
      this.logger.log('RediSearch Index created successfully.');
    } catch (error: unknown) {
      const err = error as Error;
      if (err.message && err.message.includes('Index already exists')) {
        this.logger.log('RediSearch Index already exists.');
      } else {
        this.logger.error('Error creating index:', err);
      }
    }
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async saveProcessedBatchData(
    records: Partial<Telemetry>[],
    latestRecordsOnly: Partial<Telemetry>[],
  ): Promise<void> {
    if (!records.length) return;

    for (let i = 0; i < this.flushRetryTime; ++i) {
      try {
        await this.dataSource.transaction(async (manager) => {
          await manager.insert(Telemetry, records);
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
        return;
      } catch (err) {
        const retryMsg = i && i < this.flushRetryTime + 1 ? `(retry after ${i} second) ` : '';
        this.logger.error(retryMsg + `error when flushing telemetry data to DB: ${err}`);
      }
    }
  }

  private getFromPipelineRes(
    results: [error: Error | null, result: unknown][] | null,
  ): [Partial<Telemetry>[], TelemetryMetricObjType] {
    if (!results || results.length === 0) {
      throw new InternalServerErrorException('flush telemetry failed at step get data from pipeline');
    }
    const records: Partial<Telemetry>[] = [];
    const deviceObj: TelemetryMetricObjType = {};
    try {
      for (let i = 0; i < results.length; i += 2) {
        const [err, data] = results[i];
        if (err === null || data !== null) {
          --this.currentBufferLength;
          if (this.currentBufferLength < 0) {
            this.currentBufferLength = 0;
            this.logger.error(`this.currentBufferLength is negative: ${this.currentBufferLength}`);
          }
          const { dataType, deviceId, metricName, timestamp, value } = data as TelemetryEntity;
          const parsedVal = parseDataType(value, dataType);
          if (!deviceObj[deviceId]) deviceObj[deviceId] = {};
          const record: Partial<Telemetry> = {
            timestamp: new Date(Number(timestamp)),
            deviceId,
            metricName,
          };
          if (dataType === DataTypeEnum.INT) record.valInt = parsedVal as number;
          else if (dataType === DataTypeEnum.DOUBLE) record.valDouble = parsedVal as number;
          else if (dataType === DataTypeEnum.BOOL) record.valBoolean = parsedVal as boolean;
          else if (dataType === DataTypeEnum.STR) record.valString = parsedVal as string;
          else if (dataType === DataTypeEnum.JSON) record.valJson = parsedVal as object;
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

  private splitQueueRedisKey(redisKey: string): [string, string, string] {
    const firstColon = redisKey.indexOf(':');
    const secondColon = redisKey.indexOf(':', firstColon + 1);
    const lastColon = redisKey.lastIndexOf(':');

    const deviceId = redisKey.slice(firstColon + 1, secondColon);
    const key = redisKey.slice(secondColon + 1, lastColon);
    const tsStr = redisKey.slice(lastColon + 1);
    return [deviceId, key, tsStr];
  }

  private parseSearchResult(result: unknown): ParsedTelemetryResult {
    let total = 0;
    let rawResults: string[][] = [];

    if (Array.isArray(result)) {
      for (let i = 0; i < result.length; i += 2) {
        const key = result[i] as string;
        const val = result[i + 1] as unknown;

        if (key === 'total_results') {
          total = Number(val) || 0;
        } else if (key === 'results') {
          rawResults = (val as string[][]) || [];
        }
      }
    }
    const items: TelemetryEntity[] = [];
    if (!total) return { total, items };
    for (let i = 0; i < rawResults.length; ++i) {
      const current = rawResults[i];
      for (let j = 0; j < current.length; ++j) {
        if (current[j] === 'extra_attributes') {
          const extraAttrs = current[j + 1];
          const entity: Record<string, unknown> = {};
          for (let k = 0; k < extraAttrs.length; k += 2) {
            const attrKey = extraAttrs[k];
            const attrVal = extraAttrs[k + 1];
            if (attrKey === 'timestamp') {
              entity[attrKey] = Number(attrVal);
            } else {
              entity[attrKey] = attrVal;
            }
          }
          items.push(entity as TelemetryEntity);
        }
      }
    }

    return { total, items };
  }

  private async searchFromQueue(
    deviceId: string,
    metricNames: string[],
    startTs: number,
    endTs: number,
  ): Promise<ParsedTelemetryResult> {
    let metricQuery = '';
    const metricListStr = metricNames.join(' | ');
    metricQuery = metricNames.length ? `@metricName:{${metricListStr}}` : '';
    const query = `@deviceId:{${deviceId}} @timestamp:[${startTs} ${endTs}] ${metricQuery}`;
    const result = await this.redisService.redisClient.call('FT.SEARCH', 'idx:telemetry', query);
    return this.parseSearchResult(result);
  }

  /**
   * @description Check whether it is possible to continue saving the `insertingCount` in this instance.
   * @param insertingCount the amount of data intended for continued storage
   * @returns true if can save, otherwise return false
   */
  checkQueueNumber(insertingCount: number): boolean {
    if (this.currentBufferLength + insertingCount > this.maxBatchSize) {
      return false;
    }
    return true;
  }

  async getDataInQueue(
    deviceId: string,
    keys: string[],
    startTs: number,
    endTs: number,
    orderBy: OrderByEnum,
  ): Promise<TelemetryHistoryData> {
    const { total, items } = await this.searchFromQueue(deviceId, keys, startTs, endTs);
    if (!total) return {};
    const records: TelemetryHistoryData = {};
    items.forEach((i) => {
      if (!records[i.metricName]) records[i.metricName] = [];
      records[i.metricName].push({
        timestamp: new Date(i.timestamp),
        value: parseDataType(i.value, i.dataType),
      });
    });
    for (const val of Object.values(records)) {
      if (orderBy === OrderByEnum.ASC) {
        val.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
      } else {
        val.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
      }
    }
    return records;
  }

  /**
   * @description save telemetry data to redis queue
   * @param data record of saving data
   * @returns number
   */
  async saveData(deviceId: string, data: TelemetryBodyData, ts: Date): Promise<void> {
    const now = ts.getTime();
    const redisPipeline = this.redisService.redisClient.pipeline();
    const redisTimeout = this.flushIntervalSecond * 1.5 * 1000;
    for (const [key, val] of Object.entries(data)) {
      const dataType = getDataType(val);
      const itemData: TelemetryEntity = {
        deviceId: deviceId,
        timestamp: now,
        metricName: key,
        dataType,
        value: val,
      };
      const redisKey = `tlqueue:${deviceId}:${key}:${now}`;
      redisPipeline.hset(redisKey, itemData);
      redisPipeline.expire(redisKey, redisTimeout);
      redisPipeline.rpush(this.TELEMETRY_REDIS_KEY, redisKey);
    }
    const res = await redisPipeline.exec();
    let len = 0;
    if (!res || res.length === 0) {
      len = 0;
    } else {
      const [err, length] = res[res.length - 1];
      if (err) {
        throw err;
      }
      len = length as number;
    }
    if (!len) {
      throw new InternalServerErrorException('System busy, failed to buffer data');
    }
    this.currentBufferLength = len;
    if (len >= this.flushBatchSize) {
      // not using await to improve response time
      this.flushTelemetryBatch().catch((err) => {
        this.logger.error('Background batch flush failed', err);
      });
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
      redisPipeline.del(tlKey);
    });
    const results = await redisPipeline.exec();
    if (!results || results.length < 2) {
      this.logger.error('get telemetry from redis buffer has error');
      return;
    }
    const [records, DeviceObj] = this.getFromPipelineRes(results);
    const deletedDeviceObj: TelemetryMetricObjType = {};
    const deletedEntities = await this.deviceLatestMetricRepository
      .createQueryBuilder('dlm')
      .select(['dlm.device_id', 'dlm.deleted_at', 'dlm.metric_name'])
      .where('device_id IN (:...deviceIds)', { deviceIds: Object.keys(DeviceObj) })
      .andWhere('deleted_at IS NOT NULL')
      .withDeleted()
      .getRawMany();
    deletedEntities.forEach((item) => {
      const dlm = item as DeviceLatestMetricRawType;
      if (dlm.deleted_at) {
        if (!deletedDeviceObj[dlm.device_id]) {
          deletedDeviceObj[dlm.device_id] = {};
        }
        deletedDeviceObj[dlm.device_id][dlm.metric_name] = dlm.deleted_at;
      }
    });
    const filteredLatest: Record<string, Partial<Telemetry>> = {};
    const filtered: Partial<Telemetry>[] = [];
    for (const rc of records) {
      // make sure there data is not undefined
      if (!rc.deviceId || !rc.metricName || !rc.timestamp) {
        this.logger.error('logic bug, telemetry rc data is null');
        continue;
      }
      // check whether rc has been deleted before by user
      if (deletedDeviceObj[rc.deviceId] && deletedDeviceObj[rc.deviceId][rc.metricName]) {
        const deletedDate = deletedDeviceObj[rc.deviceId][rc.metricName];
        const checkingDate = new Date(rc.timestamp);
        if (deletedDate >= checkingDate) {
          continue;
        }
      }
      filtered.push(rc);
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
      await this.saveProcessedBatchData(filtered, Object.values(filteredLatest));
      this.logger.log(`Complete processed batch of ${records.length} telemetry.`);
    }
    this.isFlushing = false;
  }
}
