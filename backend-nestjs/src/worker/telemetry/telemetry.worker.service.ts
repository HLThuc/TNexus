import { RedisSubscription } from '@/redis/constants/redis.data';
import { RedisService } from '@/redis/redis.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { MetricDataType } from '@/shared/data/common.data';
import { DataTypeEnum } from '@/shared/data/common.enum';
import { getDataType, sleep, validateInstance } from '@/shared/utils/common.util';
import { RedisChannel, RedisKey } from '@/shared/utils/redis-key.util';
import { TelemetryMetricObjType } from '@/telemetry/constants/telemetry.data';
import { TelemetryBufferDto } from '@/telemetry/dto/telemetry.dto';
import { DeviceLatestMetric } from '@/telemetry/entities/device-latest-metric.entity';
import { Telemetry } from '@/telemetry/entities/telemetry.entity';
import {
  Injectable,
  InternalServerErrorException,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm/browser';

@Injectable()
export class TelemetryWorkerService implements OnApplicationBootstrap, OnApplicationShutdown {
  private logger = new Logger(TelemetryWorkerService.name);
  private timer?: NodeJS.Timeout;
  private flushBatchSize: number = 500;
  private flushIntervalSecond: number = 5;
  private isFlushing: boolean = false;
  private flushRetryTime: number = 3;
  private flushTelemetrySub?: RedisSubscription;
  private idxExecutionCb = async () => {
    await this.indexTelemetryHash();
  };
  private luaGetTelemetryFromQueue = `
  local queue = KEYS[1]
    local processingQueue = KEYS[2]
    local count = tonumber(ARGV[1])

    if not count or count <= 0 then
      return {}
    end

    -- Get items from processingQueue (left get)
    local items = redis.call("LRANGE", processingQueue, 0, count - 1)

    if #items > 0 then
        -- Return items and their quantity
        return items
    else
        -- Move items from queue to processingQueue
        local popRes = redis.call("LMPOP", 1, queue, "LEFT", "COUNT", count)
        
        if popRes == nil or popRes == false then
          return {}
        end

        local movedItems = popRes[2]
        if movedItems == nil or #movedItems == 0 then
          return {}
        end
        redis.call("RPUSH", processingQueue, unpack(movedItems))
        
        -- Return the moved items and their quantity
        return movedItems
    end
  `;

  constructor(
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(DeviceLatestMetric)
    private readonly deviceLatestMetricRepository: Repository<DeviceLatestMetric>,
  ) {}

  async onApplicationBootstrap() {
    this.flushBatchSize = +this.configService.get<number>('TELEMETRY_BATCH_SIZE', 500);
    this.flushIntervalSecond = +this.configService.get<number>('TELEMETRY_FLUSH_INTERVAL_SEC', 30);
    this.flushRetryTime = +this.configService.get<number>('TELEMETRY_FLUSH_RETRY_TIME', 3);
    if (this.flushRetryTime <= 0) this.flushRetryTime = 1;
    this.timer = setInterval(() => {
      this.processTelemetryBatch().catch((err) => {
        this.logger.error('Error occurred during telemetry batch flush', err);
      });
    }, this.flushIntervalSecond * 1000);
    this.flushTelemetrySub = await this.redisService.subscribe(
      RedisChannel.FLUSH_TELEMETRY,
      async (channel, message) => {
        if (channel === RedisChannel.FLUSH_TELEMETRY) {
          this.logger.log(`Received flush message: ${message}`);
          try {
            await this.processTelemetryBatch();
          } catch (error) {
            this.logger.error('Error flushing buffer upon signal:', error);
          }
        }
      },
    );
    await this.redisService.subscribeOnReadyEvent('telemetry', this.idxExecutionCb);
    this.redisService.redisTlClient.defineCommand('getTelemetryFromQueue', {
      lua: this.luaGetTelemetryFromQueue,
      numberOfKeys: 2,
    });
  }

  async onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    await this.flushTelemetrySub?.unsubscribe();
    this.redisService.unsubscribeOnReadyEvent('telemetry', this.idxExecutionCb);
  }

  // creates a RediSearch index for efficient telemetry data querying.
  private async indexTelemetryHash(): Promise<void> {
    try {
      // prettier-ignore
      await this.redisService.redisTlClient.call(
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

  private getErrorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  private getErrorStack(error: unknown): string | undefined {
    return error instanceof Error ? error.stack : undefined;
  }

  private isRetryableDbError(err: any): boolean {
    if (!err || typeof err !== 'object') return false;

    const error = err as {
      code?: string;
      driverError?: { code?: string };
    };

    const code = error.driverError?.code ?? error.code;

    // Connection exceptions
    if (code?.startsWith('08')) return true;

    // Transaction rollback
    if (code === '40001') return true; // Serialization failure
    if (code === '40P01') return true; // Deadlock

    // Resource unavailable
    const retryableCodes = new Set([
      '53300', // Too many connections
      '53400', // Configuration limit exceeded
      '55P03', // Lock not available
      '57P01', // Admin shutdown
      '57P02', // Crash shutdown
      '57P03', // Cannot connect now
    ]);

    // Network errors
    const networkCodes = new Set([
      'ECONNRESET',
      'ECONNREFUSED',
      'ETIMEDOUT',
      'EPIPE',
      'EHOSTUNREACH',
      'ENETUNREACH',
      'EAI_AGAIN',
    ]);
    if (!code) return false;
    return retryableCodes.has(code) || networkCodes.has(code);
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
      } catch (err: unknown) {
        const message = this.getErrorMessage(err);
        const stack = this.getErrorStack(err);

        if (!this.isRetryableDbError(err)) {
          this.logger.error(`Non-retryable DB error, dropping batch (${records.length} records): ${message}`, stack);
          return false;
        }

        this.logger.error(`Retryable DB error (${i + 1}/${this.flushRetryTime}): ${message}`, stack);

        if (i < this.flushRetryTime - 1) {
          await sleep(1000 * (i + 1));
        } else {
          success = false;
        }
      }
    }
    if (!success) this.logger.error(`DB retry exhausted, dropping batch (${records.length} records)`);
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
        if (!err && rawData) {
          let data: TelemetryBufferDto;
          try {
            data = validateInstance(TelemetryBufferDto, rawData);
          } catch {
            continue;
          }
          const { deviceId, metricName, timestamp, value } = data;
          if (!deviceObj[deviceId]) deviceObj[deviceId] = {};
          const record: Partial<Telemetry> = {
            timestamp: new Date(timestamp),
            deviceId,
            metricName,
          };
          let parsedVal: MetricDataType | undefined;
          try {
            parsedVal = JSON.parse(value) as MetricDataType;
          } catch (err) {
            this.logger.error(`Invalid telemetry record: ${err}`);
            continue;
          }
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

  private async flushTelemetryBatch(): Promise<void> {
    // set isFlushing to prevent race condition redis resource
    const tlKeys = await this.redisService.redisTlClient.getTelemetryFromQueue(
      RedisKey.telemetryQueue,
      RedisKey.telemetryProcessingQueue,
      this.flushBatchSize,
    );
    const count = tlKeys.length;
    if (!count) {
      return;
    }
    const redisPipeline = this.redisService.redisTlClient.pipeline();
    tlKeys.forEach((tlKey) => {
      redisPipeline.hgetall(tlKey);
    });
    const results = await redisPipeline.exec();
    if (!results || !results.length) {
      this.logger.error('get telemetry from redis buffer has error');
      return;
    }
    const [records, DeviceObj] = this.getFromPipelineRes(results);
    if (!records.length) {
      this.logger.error(`unable to handle error batch: ${JSON.stringify(tlKeys)}`);
      await this.redisService.redisTlClient.ltrim(RedisKey.telemetryProcessingQueue, count, -1);
      return;
    }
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
    const filtered: Record<string, Partial<Telemetry>> = {};
    const deviceIds: Record<string, boolean> = {};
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
      const filterKey = `${rc.deviceId}-${rc.metricName}-${time.getTime()}`;
      filtered[filterKey] = rc; // dedup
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
    const listData = Object.values(filtered);
    const delKeys: string[] = [];
    const flushSuccess = await this.saveProcessedBatchData(listData, Object.values(filteredLatest));
    if (!flushSuccess) {
      // delete cache field limit
      Object.keys(deviceIds).forEach((deviceId) => delKeys.push(RedisKey.telemetryLimit(deviceId)));
    }
    const newPipeline = this.redisService.redisTlClient.pipeline();
    newPipeline.del(delKeys);
    await this.redisService.redisTlClient.ltrim(RedisKey.telemetryProcessingQueue, count, -1);
    tlKeys.forEach((tlKey) => newPipeline.del(tlKey));
    await newPipeline.exec();
    this.logger.log(`Complete processed batch of ${records.length} telemetry.`);
  }

  async processTelemetryBatch(): Promise<void> {
    if (this.isFlushing) return;
    this.isFlushing = true;
    try {
      await this.flushTelemetryBatch();
      let len = await this.redisService.redisTlClient.llen(RedisKey.telemetryQueue);
      while (len && Number(len) >= this.flushBatchSize) {
        await this.flushTelemetryBatch();
        len = await this.redisService.redisTlClient.llen(RedisKey.telemetryQueue);
      }
    } catch (err) {
      this.logger.error(`error when processing telemetry: ${err}`);
    }
    this.isFlushing = false;
  }
}
