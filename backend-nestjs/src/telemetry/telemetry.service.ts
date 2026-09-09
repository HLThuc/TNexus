import { DeviceService } from '@/devices/device.service';
import { RuleService } from '@/rules/rule.service';
import { MetricDataType } from '@/shared/data/common.data';
import {
  CompareOperatorEnum,
  OrderByEnum,
  TelemetryScopeEnum,
} from '@/shared/data/common.enum';
import { compareTelemetryData } from '@/shared/utils/compare.util';
import { processTelemetryRawData } from '@/shared/utils/process-telemetry-data.util';
import { CurrentUserDto } from '@/users/dto/user.dto';
import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, Repository } from 'typeorm';
import {
  TelemetryCacheData,
  TelemetryQueueData,
} from './constants/telemetry.data';
import { DeviceLatestMetricCacheService } from './device-latest-metric-cache.service';
import {
  GetTelemetryHistoryDto,
  saveTelemetryDto,
  TelemetryHistoryData,
} from './dto/telemetry.dto';
import { DeviceLatestMetric } from './entities/device-latest-metric.entity';
import { Telemetry } from './entities/telemetry.entity';
import { TelemetryBatchService } from './telemetry-batch.service';

@Injectable()
export class TelemetryService {
  private logger = new Logger(TelemetryService.name);
  constructor(
    private readonly deviceService: DeviceService,
    private readonly ruleService: RuleService,
    private readonly telemetryBatchService: TelemetryBatchService,
    private readonly deviceLatestMetricCacheService: DeviceLatestMetricCacheService,
    @InjectRepository(Telemetry)
    private readonly telemetryRepository: Repository<Telemetry>,
    @InjectRepository(DeviceLatestMetric)
    private readonly deviceLatestMetricRepository: Repository<DeviceLatestMetric>,
  ) {}

  async saveData(
    payload: saveTelemetryDto,
    currentUser: CurrentUserDto,
  ): Promise<void> {
    await this.deviceService.validateDeviceOwnership(
      payload.deviceId,
      currentUser,
    );
    if (typeof payload.data !== 'object') {
      throw new HttpException(
        'data input must be object type',
        HttpStatus.FORBIDDEN,
      );
    }
    const now = new Date();
    const data: TelemetryQueueData = {
      timestamp: now,
      deviceId: payload.deviceId,
      data: payload.data,
    };
    const cacheData: TelemetryCacheData = {};
    await this.telemetryBatchService.saveData(data);
    for (const [key, value] of Object.entries(data)) {
      await this.ruleService.checkHandleThreshold(
        payload.deviceId,
        TelemetryScopeEnum.TELEMETRY,
        key,
        value,
      );
      cacheData[key] = {
        timestamp: now,
        value: value,
      };
    }
    await this.deviceLatestMetricCacheService.saveMulti(
      currentUser.id,
      cacheData,
    );
  }

  async getLatestTelemetryData(
    currentUser: CurrentUserDto,
    deviceId: string,
    metricNames: string[],
  ): Promise<TelemetryHistoryData> {
    const cachedData = await this.deviceLatestMetricCacheService.getMulti(
      deviceId,
      metricNames,
    );
    const restKeys = cachedData.restKeys;
    // return cached data if cached full metricNames
    if (metricNames.length && restKeys.length === 0) {
      return cachedData.data;
    }
    await this.deviceService.validateDeviceOwnership(deviceId, currentUser);
    const rawData: DeviceLatestMetric[] =
      await this.deviceLatestMetricRepository.find({
        where: {
          deviceId: deviceId,
          ...(restKeys.length && { metricName: In(restKeys) }),
        },
      });
    await this.deviceLatestMetricCacheService.saveMultiEntity(rawData);
    const res = rawData.reduce((acc, item) => {
      const key = item.metricName;
      if (!acc[key]) {
        acc[key] = [];
      }
      const val = processTelemetryRawData(item);
      acc[key].push({
        timestamp: item.timestamp,
        value: val,
      });
      return acc;
    }, {} as TelemetryHistoryData);
    return { ...res, ...cachedData.data };
  }

  async getTelemetryHistory(
    currentUser: CurrentUserDto,
    queryData: GetTelemetryHistoryDto,
    deviceId: string,
  ): Promise<TelemetryHistoryData> {
    // TODO implement cached data (cached and fix data in batch insert delay)
    if (queryData.startTs >= queryData.endTs) {
      throw new ForbiddenException('endTs must greater than startTs');
    }
    await this.deviceService.validateDeviceOwnership(deviceId, currentUser);
    let metricNames = queryData.key || [];
    if (metricNames.length) {
      // filter to remove deleted metric name in this device
      const res = await this.deviceLatestMetricRepository
        .createQueryBuilder()
        .select('metric_name')
        .where('device_id = :deviceId', { deviceId: deviceId })
        .andWhere('metric_name IN (:...metricNames)', { metricNames })
        .andWhere('deleted_at IS NULL')
        .getMany();
      metricNames = res.map((item) => item.metricName);
    }
    const rawData = await this.telemetryRepository.find({
      where: {
        deviceId: deviceId,
        ...(metricNames.length && { metricName: In(metricNames) }),
        timestamp: Between(
          new Date(queryData.startTs),
          new Date(queryData.endTs),
        ),
      },
      take: queryData.limit || 500,
      order: {
        timestamp: queryData.orderBy || OrderByEnum.ASC,
      },
    });
    return rawData.reduce(
      (acc, item) => {
        const key = item.metricName;
        if (!acc[key]) {
          acc[key] = [];
        }
        const val = processTelemetryRawData(item);
        acc[key].push({
          timestamp: item.timestamp,
          value: val,
        });
        return acc;
      },
      {} as Record<string, { timestamp: Date; value: any }[]>,
    );
  }

  async deleteTelemetryData(
    currentUser: CurrentUserDto,
    deviceId: string,
    metricName: string[],
  ): Promise<boolean> {
    await this.deviceService.validateDeviceOwnership(deviceId, currentUser);
    const res = await this.deviceLatestMetricRepository.delete({
      deviceId: deviceId,
      metricName: In(metricName),
    });
    if (res.affected !== 0) {
      await this.ruleService.checkDeleteThreshold(
        deviceId,
        TelemetryScopeEnum.TELEMETRY,
        metricName,
      );
      return true;
    }
    return false;
  }

  async checkThreshold(
    deviceId: string,
    metricName: string,
    operator: CompareOperatorEnum,
    value: any,
  ): Promise<boolean> {
    const latestTelmetry = await this.deviceLatestMetricRepository.findOne({
      where: {
        deviceId,
        metricName,
      },
    });
    if (!latestTelmetry) {
      return false;
    }
    // get data from object
    const checkingData = processTelemetryRawData(latestTelmetry);
    return compareTelemetryData(checkingData, value, operator);
  }

  async saveSingleData(
    deviceId: string,
    key: string,
    value: MetricDataType,
  ): Promise<void> {
    const record = this.deviceLatestMetricRepository.create({
      deviceId: deviceId,
      metricName: key,
      timestamp: new Date(),
    });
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
      record.valJson = value as Record<string, unknown>;
    }
    await this.deviceLatestMetricRepository.save(record);
  }
}
