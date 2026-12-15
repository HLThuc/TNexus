import { RedisService } from '@/redis/redis.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { MetricDataType } from '@/shared/data/common.data';
import { RedisKey } from '@/shared/utils/redis-key.util';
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
import type { ParsedTelemetryResult, TelemetryEntity, TelemetryHistoryData } from './constants/telemetry.data';
import { TelemetryBodyData } from './constants/telemetry.data';

/**
 * @description Service for handling batch telemetry data operations
 * This service manages the queuing and processing of telemetry data in Redis,
 * including saving data to a queue, searching through queued data, and
 * managing the flush process.
 */
@Injectable()
export class TelemetryBatchService implements OnModuleInit, OnModuleDestroy {
  private readonly FLUSH_TELEMTRY_CHANEL = 'flush-telemetry-chanel';
  private logger = new Logger(TelemetryBatchService.name);
  private flushBatchSize: number = 500;
  private maxBatchSize: number = 2500;
  private flushIntervalSecond: number = 5;
  private flushRetryTime: number = 0;
  private lastNotifyTs: number = 0;
  private idxExecutionCb = async () => {
    await this.indexTelemetryHash();
  };

  constructor(
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
  ) {}

  async onModuleInit() {
    this.flushBatchSize = +this.configService.get<number>('TELEMETRY_BATCH_SIZE', 500);
    this.flushIntervalSecond = +this.configService.get<number>('TELEMETRY_FLUSH_INTERVAL_SEC', 30);
    this.flushRetryTime = +this.configService.get<number>('TELEMETRY_FLUSH_RETRY_TIME', 3);
    if (this.flushRetryTime <= 0) this.flushRetryTime = 1;

    this.maxBatchSize = this.flushBatchSize * 50;
    await this.redisService.subscribeOnReadyEvent(this.idxExecutionCb);
  }

  onModuleDestroy() {
    this.redisService.unsubscribeOnReadyEvent(this.idxExecutionCb);
  }

  // creates a RediSearch index for efficient telemetry data querying.
  private async indexTelemetryHash(): Promise<void> {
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
    this.logger.log('telemetry data has been indexed');
  }

  /**
   * @description Parse RedisSearch results into structured telemetry data
   * Converts raw RedisSearch response into a more usable format with total count and items array.
   */
  private parseSearchResult(result: unknown): ParsedTelemetryResult {
    let total = 0;
    let rawResults: string[][] = [];

    if (Array.isArray(result)) {
      for (let i = 0; i < result.length - 1; i += 2) {
        const key: unknown = result[i];
        const val: unknown = result[i + 1];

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

  /**
   * @description Search for telemetry data in Redis queue
   * Performs a RediSearch query to find telemetry records matching the given criteria.
   */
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
   * @description Get telemetry data from queue within specified time range
   * Retrieves and filters telemetry records based on device ID, metric names,
   * timestamp range, and deletion status.
   */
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
          value: JSON.parse(i.value) as MetricDataType,
        });
      }
    });
    return records;
  }

  /**
   * @description Save telemetry data to Redis queue
   * Adds telemetry data for a device into the Redis queue with proper structure.
   * @param deviceId The identifier of the device sending telemetry data
   * @param data The telemetry data to be saved
   * @param ts Timestamp when the data was recorded
   * @param shouldThrow Whether to throw an exception if buffer is full
   */
  async saveData(deviceId: string, data: TelemetryBodyData, ts: Date, shouldThrow: boolean): Promise<void> {
    const pairs = Object.entries(data);
    if (!pairs.length) return;
    const llen = await this.redisService.redisClient.llen(RedisKey.telemetryQueue);
    if (llen && Number(llen) >= this.maxBatchSize) {
      if (shouldThrow) {
        throw new HttpException(
          {
            statusCode: HttpStatus.SERVICE_UNAVAILABLE,
            error: 'Service Unavailable',
            code: 'TELEMETRY_QUEUE_FULL',
            message: 'System is currently experiencing high load. Please retry later.',
          },
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
      return;
    }
    const now = ts.getTime();
    const redisPipeline = this.redisService.redisClient.pipeline();
    const redisTimeout = this.flushIntervalSecond * 2 * 1000;
    for (const [key, val] of pairs) {
      const itemData: TelemetryEntity = {
        deviceId: deviceId,
        timestamp: now,
        metricName: key,
        value: JSON.stringify(val),
      };
      const redisKey = RedisKey.genTelemetryKey(deviceId);
      redisPipeline.hset(redisKey, itemData);
      redisPipeline.expire(redisKey, redisTimeout);
      redisPipeline.rpush(RedisKey.telemetryQueue, redisKey);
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
    }
    if (!len) {
      throw new InternalServerErrorException(ExceptionMessages.SYSTEM_BUSY_BUFFER_FAILED);
    }
    const nowTs = Date.now();
    if (llen + pairs.length >= this.flushBatchSize && nowTs - this.lastNotifyTs >= 500) {
      this.lastNotifyTs = nowTs;
      await this.redisService.redisClient.publish(this.FLUSH_TELEMTRY_CHANEL, 'flush');
    }
  }
}
