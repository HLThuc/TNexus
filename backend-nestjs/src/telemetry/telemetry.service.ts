import { JwtPayload } from '@/auth/constants/auth.data';
import { DeviceService } from '@/devices/device.service';
import { RedisService } from '@/redis/redis.service';
import { RuleService } from '@/rules/rule.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { TelemetryActionData } from '@/shared/data/common.data';
import { CompareOperatorEnum, OrderByEnum, TelemetryScopeEnum } from '@/shared/data/common.enum';
import { compareTelemetryData } from '@/shared/utils/compare.util';
import { singleFlightLock } from '@/shared/utils/distributed-lock.util';
import { processTelemetryRawData } from '@/shared/utils/process-telemetry-data.util';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { publishWebsocketMessage } from '@/shared/utils/websocket.ultil';
import { RedisWebsocketData } from '@/worker/websockets/constants/websocket.data';
import { BadRequestException, ForbiddenException, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { Between, DataSource, In, LessThan, Repository } from 'typeorm';
import {
  SaveTelemetryType,
  TelemetryHistoryData,
  TelemetryHistorySingleData,
  TelemetryLatestData,
} from './constants/telemetry.data';
import { DeviceLatestMetricCacheService } from './device-latest-metric-cache.service';
import { GetTelemetryHistoryDto } from './dto/telemetry.dto';
import { DeviceLatestMetric } from './entities/device-latest-metric.entity';
import { Telemetry } from './entities/telemetry.entity';
import { TelemetryBatchService } from './telemetry-batch.service';

@Injectable()
export class TelemetryService implements OnApplicationBootstrap {
  private logger = new Logger(TelemetryService.name);
  private readonly maxFieldNumber = 50;
  private readonly cacheFieldTimeout = 3600;

  /**
   * Redis Lua script for checking field limits in telemetry storage.
   * This script ensures that the number of fields in a device's telemetry scope
   * doesn't exceed the maximum allowed (maxFieldNumber).
   *
   * The script:
   * 1. Checks if there are already more than maxFieldNumber fields cached
   * 2. If not, checks whether adding new fields would exceed the limit
   * 3. Updates Redis hash with new fields if within limits
   * 4. Returns status codes:
   *    - 0: Would exceed field limit
   *    - 1: Successfully added fields (or already existed)
   *    - 2: No existing data, need to initialize from DB
   */
  private readonly luaCheckLimit = `
    local hkey = KEYS[1]
    local limit = ${this.maxFieldNumber}
    local currentFields = redis.call('HKEYS', hkey)
    local currentCount = #currentFields
    if currentCount == 0 then return 2 end
    if currentCount > limit then return 0 end
    
    local existingMap = {}
    for i = 1, currentCount do
        existingMap[currentFields[i]] = true
    end

    local newKeysCount = 0
    local keysToAdd = {hkey}
    for i = 1, #ARGV do
        local field = ARGV[i]
        if not existingMap[field] then
            existingMap[field] = true
            newKeysCount = newKeysCount + 1
            table.insert(keysToAdd, field)
            table.insert(keysToAdd, '1')
        end
    end

    if currentCount + newKeysCount > limit then return 0 end

    if #keysToAdd > 1 then
        redis.call('HSET', unpack(keysToAdd))
    end
    return 1
  `;

  constructor(
    private readonly deviceService: DeviceService,
    private readonly ruleService: RuleService,
    private readonly telemetryBatchService: TelemetryBatchService,
    private readonly deviceLatestMetricCacheService: DeviceLatestMetricCacheService,
    private readonly redisService: RedisService,
    @InjectRepository(Telemetry)
    private readonly telemetryRepository: Repository<Telemetry>,
    @InjectRepository(DeviceLatestMetric)
    private readonly deviceLatestMetricRepository: Repository<DeviceLatestMetric>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  onApplicationBootstrap() {
    this.redisService.redisClient.defineCommand('checkTelemetryLimit', { lua: this.luaCheckLimit, numberOfKeys: 1 });
  }

  /**
   * Performs a database transaction to soft delete metrics that are no longer present
   * and insert new metrics with a soft deleted status.
   *
   * This method:
   * 1. Soft deletes existing metrics in the DeviceLatestMetric table where their timestamp is less than 'now'
   *    and they exist in oldMetricNames.
   * 2. Inserts new metric names that don't already exist, marking them as soft deleted,
   *    using an upsert logic with conditions to overwrite only if necessary.
   *
   * @param deviceId The ID of the device
   * @param oldMetricNames Array of existing metric names to be soft-deleted
   * @param newDeletedMetrics Array of new metric names to insert as soft deleted records
   * @param now Current timestamp for deletion marking
   */
  private async dbTransactionDelete(
    deviceId: string,
    oldMetricNames: string[],
    newDeletedMetrics: string[],
    now: Date,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      if (oldMetricNames.length) {
        await manager.update(
          DeviceLatestMetric,
          {
            deviceId: deviceId,
            metricName: In(oldMetricNames),
            timestamp: LessThan(now),
          },
          {
            deletedAt: now,
            lastDeletedAt: now,
          },
        );
      }
      if (newDeletedMetrics.length) {
        await manager
          .createQueryBuilder()
          .insert()
          .into(DeviceLatestMetric)
          .values(
            newDeletedMetrics.map((metricName) => {
              return {
                deviceId,
                metricName,
                timestamp: now,
                deletedAt: now,
                lastDeletedAt: now,
              };
            }),
          )
          .orUpdate(['timestamp', 'deleted_at', 'last_deleted_at'], ['device_id', 'metric_name'], {
            overwriteCondition: {
              // only override if this metric name has not deleted or data is newer than deleted time
              where: `
                EXCLUDED.deleted_at > device_latest_metrics.timestamp 
                AND (
                  device_latest_metrics.deleted_at IS NULL 
                  OR EXCLUDED.deleted_at > device_latest_metrics.deleted_at
                )
              `,
            },
          })
          .execute();
      }
    });
  }

  /**
   * Checks if the number of fields in telemetry data is within limit
   * @param deviceId The ID of the device
   * @param payload The telemetry data payload to check
   * @param retry Retry counter (recursion only)
   */
  async checkFieldLimitNumber(deviceId: string, payload: SaveTelemetryType, retry: number = 0): Promise<boolean> {
    if (retry > 3) throw new BadRequestException(ExceptionMessages.CHECK_FIELD_LIMIT_FAILED);
    const { data } = payload;
    const hashKey = RedisKey.telemetryLimit(deviceId);
    const redisClient = this.redisService.redisClient;
    const newMetricNames = Object.keys(data);
    const cachedStatus = await this.redisService.redisClient.checkTelemetryLimit(hashKey, ...newMetricNames);
    if (cachedStatus === 2) {
      // cache miss
      let isProducer = false;
      const result = await singleFlightLock<boolean>(this.redisService, hashKey, async () => {
        isProducer = true;
        const metricNames = await this.deviceLatestMetricRepository
          .createQueryBuilder('tl')
          .select('tl.metric_name', 'key')
          .where('tl.device_id = :deviceId', { deviceId })
          .withDeleted()
          .getRawMany<{ key: string }>();
        if (!metricNames.length) {
          return true;
        }
        const metricNameMap: Record<string, boolean> = {};
        metricNames.forEach((item) => {
          metricNameMap[item.key] = true;
        });
        const metricNameMapAfter = { ...metricNameMap };
        for (const key of newMetricNames) {
          metricNameMapAfter[key] = true;
        }
        const redisPipeline = redisClient.pipeline();
        if (Object.keys(metricNameMapAfter).length <= this.maxFieldNumber) {
          redisPipeline.hset(hashKey, metricNameMapAfter);
          redisPipeline.expire(hashKey, this.cacheFieldTimeout);
          await redisPipeline.exec();
          return true;
        } else {
          redisPipeline.hset(hashKey, metricNameMap);
          redisPipeline.expire(hashKey, this.cacheFieldTimeout);
          await redisPipeline.exec();
          return false;
        }
      });
      // producer will cache data, other rq will query this cached data by use recursion
      if (isProducer && result.status === 'ok' && result.data !== undefined) return result.data;
      else return this.checkFieldLimitNumber(deviceId, payload, retry + 1);
    }
    return cachedStatus === 1;
  }

  /**
   * Deletes the cache metrics for a device
   * @param deviceId The ID of the device
   */
  async deleteCacheMetrics(deviceId: string): Promise<void> {
    const hashKey = RedisKey.telemetryLimit(deviceId);
    await this.redisService.del(hashKey);
  }

  /**
   * Saves telemetry data for a device
   * @param deviceId The ID of the device
   * @param payload The telemetry data to save
   * @param currentUser Optional user context for validation
   */
  async saveData(deviceId: string, payload: SaveTelemetryType, currentUser?: JwtPayload): Promise<void> {
    if (currentUser) await this.deviceService.validateDeviceOwnership(deviceId, currentUser);
    const { data } = payload;
    if (typeof payload.data !== 'object') {
      throw new ForbiddenException(ExceptionMessages.DATA_INPUT_MUST_BE_OBJECT);
    }
    const satifyFieldLimit = await this.checkFieldLimitNumber(deviceId, payload);
    if (!satifyFieldLimit) {
      if (currentUser) {
        throw new BadRequestException(
          ExceptionMessages.MAX_FIELD_NUMBER_EXCEEDED.replace('{max}', String(this.maxFieldNumber)),
        );
      }
      return;
    }
    const now = new Date();
    const cacheData: TelemetryLatestData = {};
    // push data to buffer in redis
    await this.telemetryBatchService.saveData(deviceId, data, now, currentUser !== undefined);
    const wsData: TelemetryActionData = {
      deviceId,
      scope: TelemetryScopeEnum.TELEMETRY,
      action: 'UPDATE',
      data,
      timestamp: now.getTime(),
    };
    const owners = await this.deviceService.getDeviceOwners(deviceId);
    const wsMessage: RedisWebsocketData = {
      topics: owners,
      payload: JSON.stringify(wsData),
    };
    // publish ws message to subscribed clients
    await publishWebsocketMessage(this.redisService, 'TELEMETRY', wsMessage);
    // check whether there are any rule thresholds that need to be triggered
    for (const [key, value] of Object.entries(data)) {
      try {
        await this.ruleService.checkThresholdAndProcess(deviceId, TelemetryScopeEnum.TELEMETRY, key, value);
      } catch (err) {
        this.logger.error(`check rule threshold failed with error: ${err}`);
      }
      cacheData[key] = {
        timestamp: now.getTime(),
        value: value,
      };
    }
    // cache device latest metric
    await this.deviceLatestMetricCacheService.saveMulti(deviceId, cacheData);
  }

  /**
   * Gets the latest telemetry data for specified metrics
   * @param deviceId The ID of the device
   * @param metricNames Array of metric names to retrieve
   * @param currentUser Optional user context for validation
   */
  async getLatestTelemetryData(
    deviceId: string,
    metricNames: string[],
    currentUser?: JwtPayload,
  ): Promise<TelemetryLatestData> {
    if (currentUser) await this.deviceService.validateDeviceOwnership(deviceId, currentUser);
    // get cached data from redis
    const { data: cachedData, rest: restKeys } = await this.deviceLatestMetricCacheService.getMulti(
      deviceId,
      metricNames,
    );
    let filterKeys: string[] = [];
    if (metricNames.length && restKeys.length) {
      filterKeys = restKeys;
    } else {
      filterKeys = metricNames;
    }
    // query data from psql (including deleted metric names)
    const rawData: DeviceLatestMetric[] = await this.deviceLatestMetricRepository.find({
      where: {
        deviceId: deviceId,
        ...(filterKeys.length && { metricName: In(filterKeys) }),
      },
      withDeleted: true,
    });
    const result: TelemetryLatestData = {};
    const notCachedRecord: Record<string, DeviceLatestMetric> = {};
    rawData.forEach((data) => {
      if (data.metricName in cachedData) {
        if (data.deletedAt && data.deletedAt.getTime() >= cachedData[data.metricName].timestamp) {
          // cached & deleted
          delete cachedData[data.metricName];
        }
      } else if (!data.deletedAt) {
        // not cached & existing
        result[data.metricName] = {
          timestamp: data.timestamp.getTime(),
          value: processTelemetryRawData(data),
        };
        notCachedRecord[data.metricName] = data;
      }
    });
    // cache data
    await this.deviceLatestMetricCacheService.saveMultiEntity(Object.values(notCachedRecord));
    return { ...result, ...cachedData };
  }

  /**
   * Gets telemetry history for a device within specified time range
   * @param currentUser User context for validation
   * @param queryData Query parameters for the history request
   * @param deviceId The ID of the device
   */
  async getTelemetryHistory(
    currentUser: JwtPayload,
    queryData: GetTelemetryHistoryDto,
    deviceId: string,
  ): Promise<TelemetryHistoryData> {
    const orderType = queryData.orderBy || OrderByEnum.ASC;
    if (queryData.startTs >= queryData.endTs) {
      throw new ForbiddenException(ExceptionMessages.END_TS_MUST_GREATER);
    }
    await this.deviceService.validateDeviceOwnership(deviceId, currentUser);
    let metricNames = queryData.metricName || [];
    // filter to remove the hard deleted metricName in this device, only get data since lastDeletedAt time
    const query = this.deviceLatestMetricRepository
      .createQueryBuilder()
      .where('device_id = :deviceId', { deviceId: deviceId });
    if (metricNames.length) {
      query.andWhere('metric_name IN (:...metricNames)', { metricNames });
    }
    const res = await query.withDeleted().getMany();
    if (!res.length) return {};
    // object {[deviceId]: lastDeletedAt} used to remove the data older than lastDeletedAt time
    const dataDeletedAt: Record<string, Date> = {};
    metricNames = res.map((item) => {
      if (item.lastDeletedAt) {
        dataDeletedAt[item.metricName] = item.lastDeletedAt;
      }
      return item.metricName;
    });
    // query time-series data from timescaleDB
    const dbData = await this.telemetryRepository.find({
      where: {
        deviceId: deviceId,
        metricName: In(metricNames),
        timestamp: Between(new Date(queryData.startTs), new Date(queryData.endTs)),
      },
      take: queryData.limit || 50,
      order: { timestamp: orderType },
    });
    // get the data has not yet been flushed to PostgreSQL; it still resides in the Redis buffer.
    const historyData = await this.telemetryBatchService.getDataInQueue(
      deviceId,
      metricNames,
      queryData.startTs,
      queryData.endTs,
      dataDeletedAt,
    );
    const results = historyData;
    // data in redis queue batch, has not yet flush to DB
    dbData.forEach((data) => {
      const hasDeletedAt = dataDeletedAt[data.metricName];
      // if time-series data has been deleted => bypass
      if (hasDeletedAt && hasDeletedAt >= data.timestamp) return;
      if (!results[data.metricName]) results[data.metricName] = [];
      results[data.metricName].push({
        timestamp: data.timestamp.getTime(),
        value: processTelemetryRawData(data),
      });
    });
    for (const [key, value] of Object.entries(results)) {
      const filterRes: Record<number, TelemetryHistorySingleData> = {};
      // dedup
      value.forEach((item) => {
        filterRes[item.timestamp] = item;
      });
      results[key] = Object.values(filterRes);
      if (orderType === OrderByEnum.ASC) {
        results[key].sort((a, b) => a.timestamp - b.timestamp);
      } else {
        results[key].sort((a, b) => b.timestamp - a.timestamp);
      }
    }
    return results;
  }

  /**
   * Deletes telemetry data for specified metrics
   * @param currentUser User context for validation
   * @param deviceId The ID of the device
   * @param metricNames Array of metric names to delete
   */
  async deleteTelemetryData(currentUser: JwtPayload, deviceId: string, metricNames: string[]): Promise<boolean> {
    await this.deviceService.validateDeviceOwnership(deviceId, currentUser);
    await this.deleteCacheMetrics(deviceId);
    const now = new Date();
    // query device latest metric from redis cache
    const { data } = await this.deviceLatestMetricCacheService.getMulti(deviceId, metricNames);
    // query matching device latest metric from db
    const filteredMetricNames = await this.deviceLatestMetricRepository
      .createQueryBuilder('tl')
      .select('tl.metric_name', 'metricName')
      .where('device_id = :deviceId', { deviceId })
      .andWhere('metric_name IN (:...metricNames)', { metricNames })
      .getRawMany<{ metricName: string }>();
    // record of all metric name available in db
    const MetricNames: Record<string, boolean> = {};
    // list of metric name is available in db, can direct delete in psql
    const oldMetricNames: string[] = [];
    // the metric name not avaiable in db, existing in redis buffer only and waiting for flush
    const newDeletedMetrics: string[] = [];
    filteredMetricNames.forEach((item) => {
      MetricNames[item.metricName] = true;
      oldMetricNames.push(item.metricName);
    });
    Object.keys(data).forEach((metricName) => {
      if (!(metricName in MetricNames)) {
        newDeletedMetrics.push(metricName);
      }
    });
    await this.dbTransactionDelete(deviceId, oldMetricNames, newDeletedMetrics, now);
    const deletedMetricNames = [...oldMetricNames, ...newDeletedMetrics];
    // check rule threshold and set rule to disable
    try {
      await this.ruleService.checkDeleteThreshold(deviceId, TelemetryScopeEnum.TELEMETRY, deletedMetricNames);
    } catch (err) {
      this.logger.error(`error when check and delete threshold: ${err}`);
    }
    // delete cache
    await this.deviceLatestMetricCacheService.deleteMulti(deviceId, deletedMetricNames);
    const wsData: TelemetryActionData = {
      deviceId,
      scope: TelemetryScopeEnum.TELEMETRY,
      action: 'DELETE',
      data: deletedMetricNames,
      timestamp: now.getTime(),
    };
    const owners = await this.deviceService.getDeviceOwners(deviceId);
    const wsMessage: RedisWebsocketData = {
      topics: owners,
      payload: JSON.stringify(wsData),
    };
    await publishWebsocketMessage(this.redisService, 'TELEMETRY', wsMessage);
    return true;
  }

  /**
   * Compares telemetry data value with a given value using specified operator
   * @param deviceId The ID of the device
   * @param metricName The name of the metric to compare
   * @param operator Comparison operator to use
   * @param value Value to compare against
   */
  async compareWithValue(
    deviceId: string,
    metricName: string,
    operator: CompareOperatorEnum,
    value: any,
  ): Promise<boolean> {
    const latestTelmetry = await this.getLatestTelemetryData(deviceId, [metricName]);
    if (!latestTelmetry || !latestTelmetry[metricName]) {
      return false;
    }
    return compareTelemetryData(latestTelmetry[metricName].value, value, operator);
  }
}
