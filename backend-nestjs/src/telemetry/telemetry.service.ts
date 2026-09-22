import { JwtPayload } from '@/auth/constants/auth.data';
import { DeviceService } from '@/devices/device.service';
import { RedisService } from '@/redis/redis.service';
import { RuleService } from '@/rules/rule.service';
import { CompareOperatorEnum, OrderByEnum, TelemetryScopeEnum } from '@/shared/data/common.enum';
import { DataActionEvent } from '@/shared/events/telemetry-action.event';
import { compareTelemetryData } from '@/shared/utils/compare.util';
import { processTelemetryRawData } from '@/shared/utils/process-telemetry-data.util';
import { BadRequestException, ForbiddenException, HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, Repository } from 'typeorm';
import { saveTelemetryType } from './constants/telemetry.data';
import { DeviceLatestMetricCacheService } from './device-latest-metric-cache.service';
import {
  GetTelemetryHistoryDto,
  TelemetryCachedSinglelData,
  TelemetryHistoryData,
  TelemetryLatestData,
} from './dto/telemetry.dto';
import { DeviceLatestMetric } from './entities/device-latest-metric.entity';
import { Telemetry } from './entities/telemetry.entity';
import { TelemetryBatchService } from './telemetry-batch.service';

@Injectable()
export class TelemetryService {
  private logger = new Logger(TelemetryService.name);
  private readonly maxFieldNumber = 50;
  private readonly cacheFieldTimeout = 3600;
  constructor(
    private readonly deviceService: DeviceService,
    private readonly ruleService: RuleService,
    private readonly telemetryBatchService: TelemetryBatchService,
    private readonly deviceLatestMetricCacheService: DeviceLatestMetricCacheService,
    private readonly eventEmitter: EventEmitter2,
    private readonly redisService: RedisService,
    @InjectRepository(Telemetry)
    private readonly telemetryRepository: Repository<Telemetry>,
    @InjectRepository(DeviceLatestMetric)
    private readonly deviceLatestMetricRepository: Repository<DeviceLatestMetric>,
  ) {}

  async checkFieldLimitNumber(payload: saveTelemetryType): Promise<boolean> {
    const { deviceId, data } = payload;
    const hashKey = `tl-limit-${deviceId}`;
    const redisClient = this.redisService.redisClient;
    const cachedMetric = await redisClient.hgetall(hashKey);
    const newMetricNames = Object.keys(data);
    if (Object.keys(cachedMetric).length === 0) {
      const metricNames = await this.deviceLatestMetricRepository
        .createQueryBuilder('tl')
        .select('tl.metric_name', 'key')
        .where('tl.device_id = :deviceId', { deviceId })
        .getRawMany<{ key: string }>();
      const metricNameMap: Record<string, boolean> = {};
      metricNames.forEach((item) => {
        metricNameMap[item.key] = true;
      });
      const metricNameMapAfter = { ...metricNameMap };
      for (const key of newMetricNames) {
        metricNameMapAfter[key] = true;
      }
      const metricAfterSaved = Object.keys(metricNameMapAfter);
      if (metricAfterSaved.length <= this.maxFieldNumber) {
        const flatData = metricAfterSaved.flatMap((name) => [name, '']);
        await redisClient.hsetex(hashKey, 'EX', this.cacheFieldTimeout, 'FIELDS', metricAfterSaved.length, ...flatData);
        return true;
      }
      const metricBeforeSaved = Object.keys(metricNameMap);
      const flatData = metricBeforeSaved.flatMap((name) => [name, '']);
      await redisClient.hsetex(hashKey, 'EX', this.cacheFieldTimeout, 'FIELDS', metricBeforeSaved.length, ...flatData);
      return false;
    }
    let hasNewKey: boolean = false;
    newMetricNames.forEach((key) => {
      if (!(key in cachedMetric)) {
        cachedMetric[key] = '';
        hasNewKey = true;
      }
    });
    if (hasNewKey) {
      await this.redisService.del(hashKey);
    }
    return Object.keys(cachedMetric).length <= this.maxFieldNumber;
  }

  async deleteCacheMetrics(deviceId: string): Promise<void> {
    const hashKey = `tl-limit-${deviceId}`;
    await this.redisService.del(hashKey);
  }

  async saveData(payload: saveTelemetryType, currentUser?: JwtPayload): Promise<void> {
    if (currentUser) await this.deviceService.validateDeviceOwnership(payload.deviceId, currentUser);
    const { deviceId, data } = payload;
    if (typeof payload.data !== 'object') {
      throw new HttpException('data input must be object type', HttpStatus.FORBIDDEN);
    }
    const satifyFieldLimit = await this.checkFieldLimitNumber(payload);
    if (!satifyFieldLimit) {
      if (currentUser) {
        throw new BadRequestException(`The number of data fields has exceed ${this.maxFieldNumber}`);
      }
      return;
    }
    const satifyQueueLimit = await this.telemetryBatchService.checkQueueNumber(Object.keys(payload.data).length);
    if (!satifyQueueLimit) {
      if (currentUser) {
        throw new HttpException(
          'System is currently experiencing high load. Please retry later.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      return;
    }
    const now = new Date();
    const cacheData: TelemetryCachedSinglelData[] = [];
    await this.telemetryBatchService.saveData(deviceId, data, now);
    this.eventEmitter.emit(
      DataActionEvent.EVENT,
      new DataActionEvent({
        deviceId,
        scope: TelemetryScopeEnum.TELEMETRY,
        action: 'UPDATE',
        data,
        timestamp: now.getTime(),
      }),
    );
    for (const [key, value] of Object.entries(data)) {
      try {
        await this.ruleService.checkThresholdAndProcess(payload.deviceId, TelemetryScopeEnum.TELEMETRY, key, value);
      } catch (err) {
        this.logger.error(`check rule threshold failed with error: ${err}`);
      }
      cacheData.push({
        timestamp: now,
        value: value,
        metricName: key,
      });
    }
    await this.deviceLatestMetricCacheService.saveMulti(payload.deviceId, cacheData);
  }

  async getLatestTelemetryData(
    deviceId: string,
    metricNames: string[],
    currentUser?: JwtPayload,
  ): Promise<TelemetryLatestData> {
    if (currentUser) await this.deviceService.validateDeviceOwnership(deviceId, currentUser);
    const cachedData = await this.deviceLatestMetricCacheService.getMulti(deviceId, metricNames);
    const restMeticNames = cachedData.rest;
    // return cached data if cached full metricNames
    if (metricNames.length && restMeticNames.length === 0) {
      return cachedData.data;
    }
    const rawData: DeviceLatestMetric[] = await this.deviceLatestMetricRepository.find({
      where: {
        deviceId: deviceId,
        ...(restMeticNames.length && { metricName: In(restMeticNames) }),
      },
    });
    await this.deviceLatestMetricCacheService.saveMultiEntity(rawData);
    const res = rawData.reduce((acc, item) => {
      const key = item.metricName;
      const val = processTelemetryRawData(item);
      acc[key] = {
        timestamp: item.timestamp,
        value: val,
      };
      return acc;
    }, {} as TelemetryLatestData);
    return { ...res, ...cachedData.data };
  }

  async getTelemetryHistory(
    currentUser: JwtPayload,
    queryData: GetTelemetryHistoryDto,
    deviceId: string,
  ): Promise<TelemetryHistoryData> {
    const orderType = queryData.orderBy || OrderByEnum.ASC;
    if (queryData.startTs >= queryData.endTs) {
      throw new ForbiddenException('endTs must greater than startTs');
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
    const res = await query.getMany();
    // object {[deviceId]: lastDeletedAt} used to remove the data older than lastDeletedAt time
    const dataDeletedAt: Record<string, Date> = {};
    metricNames = res.map((item) => {
      if (item.lastDeletedAt) {
        dataDeletedAt[item.metricName] = item.lastDeletedAt;
      }
      return item.metricName;
    });
    const rawData = await this.telemetryRepository.find({
      where: {
        deviceId: deviceId,
        metricName: In(metricNames),
        timestamp: Between(new Date(queryData.startTs), new Date(queryData.endTs)),
      },
      take: queryData.limit || 500,
      order: {
        timestamp: orderType,
      },
    });
    // data in redis queue batch, has not yet flush to DB
    const notSavedData = await this.telemetryBatchService.getDataInQueue(
      deviceId,
      metricNames,
      queryData.startTs,
      queryData.endTs,
      orderType,
    );
    const dbData = rawData.reduce((acc, item) => {
      const key = item.metricName;
      //remove the data older than lastDeletedAt time
      if (key in dataDeletedAt && dataDeletedAt[key] > item.timestamp) {
        return acc;
      }
      const val = processTelemetryRawData(item);
      if (!acc[key]) {
        acc[key] = [];
      }
      acc[key].push({
        timestamp: item.timestamp,
        value: val,
      });
      return acc;
    }, {} as TelemetryHistoryData);
    if (!notSavedData) return dbData;
    for (const [key, val] of Object.entries(notSavedData)) {
      if (key in dbData) {
        if (orderType === OrderByEnum.ASC) {
          // if OrderBy ASC, data in redis queue will be first because this data is newest
          notSavedData[key] = [...val, ...dbData[key]];
        } else {
          notSavedData[key] = [...dbData[key], ...val];
        }
        delete dbData[key];
      }
    }
    return { ...dbData, ...notSavedData };
  }

  async deleteTelemetryData(currentUser: JwtPayload, deviceId: string, metricNames: string[]): Promise<boolean> {
    await this.deviceService.validateDeviceOwnership(deviceId, currentUser);
    await this.deleteCacheMetrics(deviceId);
    const now = new Date();
    const filteredMetricNames = await this.deviceLatestMetricRepository
      .createQueryBuilder('tl')
      .select('tl.metric_name', 'metricName')
      .where('device_id = :deviceId', { deviceId })
      .andWhere('metric_name IN (:...metricNames)', { metricNames })
      .getRawMany<{ metricName: string }>();
    if (!filteredMetricNames) return false;
    const existingMetricNames = filteredMetricNames.map((item) => item.metricName);
    const res = await this.deviceLatestMetricRepository.update(
      {
        deviceId: deviceId,
        metricName: In(existingMetricNames),
      },
      {
        deletedAt: now,
        lastDeletedAt: now,
      },
    );
    if (res.affected !== 0) {
      await this.ruleService.checkDeleteThreshold(deviceId, TelemetryScopeEnum.TELEMETRY, metricNames);
      await this.deviceLatestMetricCacheService.deleteMulti(deviceId, metricNames);
      this.eventEmitter.emit(
        DataActionEvent.EVENT,
        new DataActionEvent({
          deviceId,
          scope: TelemetryScopeEnum.TELEMETRY,
          action: 'DELETE',
          data: existingMetricNames,
          timestamp: now.getTime(),
        }),
      );
      return true;
    }
    return false;
  }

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

  /**
   * delete deleted data in device_latest_metric tables every day at 3 am
   */
  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async handlePurgeDeletedLatestMetrics(): Promise<void> {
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
}
