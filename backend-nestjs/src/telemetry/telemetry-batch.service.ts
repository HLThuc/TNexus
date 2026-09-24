import { RedisService } from '@/redis/redis.service';
import { DataTypeEnum } from '@/shared/data/common.enum';
import { getDataType, parseDataType } from '@/shared/utils/common.util';
import {
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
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
  private readonly TELEMETRY_COUNTER_KEY = 'telemetry:counter';
  private logger = new Logger(TelemetryBatchService.name);
  private timer?: NodeJS.Timeout;
  private flushBatchSize: number = 500;
  private maxBatchSize: number = 2500;
  private flushIntervalSecond: number = 5;
  private isFlushing: boolean = false;
  private flushRetryTime: number = 0;
  private thresholdLuaScript: string = '';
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

    this.maxBatchSize = this.flushBatchSize * 50;

    this.timer = setInterval(() => {
      this.processTelemetryBatch().catch((err) => {
        this.logger.error('Error occurred during telemetry batch flush', err);
      });
    }, this.flushIntervalSecond * 1000);
    this.thresholdLuaScript = `
      local counterKey = '${this.TELEMETRY_COUNTER_KEY}'
      local maxLimit = ${this.maxBatchSize}
      local addCount = tonumber(ARGV[1])

      -- get current counter val
      local current = tonumber(redis.call('GET', counterKey) or '0')

      -- check threshold
      if (current + addCount) > maxLimit then
          return 0 -- exceed
      end

      -- counterKey += addCount
      redis.call('INCRBY', counterKey, addCount)
    return 1 -- success
    `;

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
      results.forEach(([err, data]) => {
        if (err === null || data !== null) {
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
          else if (dataType === DataTypeEnum.BOOLEAN) record.valBoolean = parsedVal as boolean;
          else if (dataType === DataTypeEnum.STRING) record.valString = parsedVal as string;
          else if (dataType === DataTypeEnum.JSON) record.valJson = parsedVal as object;
          records.push(record);
        } else {
          this.logger.error(`get telemetry from redis failed with error1:${err}`);
        }
      });
      return [records, deviceObj];
    } catch (error) {
      this.logger.error('Error processing telemetry batch from Redis', error);
      return [[], {}];
    }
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
      for (let j = 0; j < current.length; j += 2) {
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

  async getDataInQueue(
    deviceId: string,
    keys: string[],
    startTs: number,
    endTs: number,
    dataDeletedAt: Record<string, Date>,
  ): Promise<TelemetryHistoryData> {
    const { total, items } = await this.searchFromQueue(deviceId, keys, startTs, endTs);
    if (!total) return {};
    const records: TelemetryHistoryData = {};
    items.forEach((i) => {
      const timeDate = new Date(i.timestamp);
      const deletedAt = dataDeletedAt[i.metricName];
      if (!deletedAt || deletedAt < timeDate) {
        if (!records[i.metricName]) records[i.metricName] = [];
        records[i.metricName].push({
          timestamp: timeDate.getTime(),
          value: parseDataType(i.value, i.dataType),
        });
      }
    });
    return records;
  }

  /**
   * @description save telemetry data to redis queue
   * @param data record of saving data
   * @returns number
   */
  async saveData(deviceId: string, data: TelemetryBodyData, ts: Date, shouldThrow: boolean): Promise<void> {
    const dataCount = Object.keys(data).length;
    const isAllowed = await this.redisService.redisClient.eval(
      this.thresholdLuaScript,
      0, // numKeys = 0
      dataCount, // ARGV[1]
    );
    if (!isAllowed) {
      if (shouldThrow) {
        throw new HttpException(
          'System is currently experiencing high load. Please retry later.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      return;
    }
    const now = ts.getTime();
    const redisPipeline = this.redisService.redisClient.pipeline();
    const redisTimeout = this.flushIntervalSecond * 2 * 1000;
    for (const [key, val] of Object.entries(data)) {
      const dataType = getDataType(val);
      const itemData: TelemetryEntity = {
        deviceId: deviceId,
        timestamp: now,
        metricName: key,
        dataType,
        value: dataType === DataTypeEnum.JSON ? JSON.stringify(val) : val,
      };
      const redisKey = `tlqueue:${deviceId}:${key}:${now}`;
      redisPipeline.hset(redisKey, itemData);
      redisPipeline.expire(redisKey, redisTimeout);
      redisPipeline.rpush(this.TELEMETRY_REDIS_KEY, redisKey);
    }
    let len = 0;
    try {
      const res = await redisPipeline.exec();
      if (!res || res.length === 0) {
        len = 0;
      } else {
        const [err, length] = res[res.length - 1];
        if (err) {
          throw err;
        }
        len = length as number;
      }
    } catch (err) {
      this.logger.error(`error when saving telemetry data to buffer: ${err}`);
      await this.redisService.redisClient.decrby(this.TELEMETRY_COUNTER_KEY, dataCount);
    }
    if (!len) {
      throw new InternalServerErrorException('System busy, failed to buffer data');
    }
    if (len >= this.flushBatchSize) {
      // not using await to improve response time
      this.processTelemetryBatch().catch((err) => {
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
      tlKeys.forEach((tlKey) => redisPipeline.del(tlKey));
      redisPipeline.decrby(this.TELEMETRY_COUNTER_KEY, tlKeys.length);
      await redisPipeline.exec();
      this.logger.log(`Complete processed batch of ${records.length} telemetry.`);
    }
    this.isFlushing = false;
  }

  async processTelemetryBatch(): Promise<void> {
    await this.flushTelemetryBatch();
    // while (false) {
    //   await this.flushTelemetryBatch();
    // }
  }
}
