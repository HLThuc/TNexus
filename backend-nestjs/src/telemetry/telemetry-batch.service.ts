import { RedisService } from '@/redis/redis.service';
import { DataTypeEnum } from '@/shared/data/common.enum';
import { getDataType, parseDataType } from '@/shared/utils/common.util';
import {
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ParsedTelemetryResult, TelemetryEntity } from './constants/telemetry.data';
import { TelemetryBodyData } from './constants/telemetry.data';
import { TelemetryHistoryData } from './dto/telemetry.dto';

@Injectable()
export class TelemetryBatchService implements OnModuleInit {
  private readonly TELEMETRY_REDIS_KEY = 'telemetry:queue';
  private readonly TELEMETRY_COUNTER_KEY = 'telemetry:counter';
  private readonly FLUSH_TELEMTRY_CHANEL = 'flush-telemetry-chanel';
  private logger = new Logger(TelemetryBatchService.name);
  private flushBatchSize: number = 500;
  private maxBatchSize: number = 2500;
  private flushIntervalSecond: number = 5;
  private flushRetryTime: number = 0;
  private thresholdLuaScript: string = '';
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
      await this.redisService.redisClient.publish(this.FLUSH_TELEMTRY_CHANEL, 'flush');
    }
  }
}
