import { DeviceService } from '@/devices/device.service';
import { RedisService } from '@/redis/redis.service';
import { RuleService } from '@/rules/rule.service';
import { MetricDataType } from '@/shared/data/common.data';
import {
  CompareOperatorEnum,
  OrderByEnum,
  TelemetryScopeEnum,
} from '@/shared/data/common.enum';
import { compareTelemetryData } from '@/shared/utils/compare.util';
import { CurrentUserDto } from '@/users/dto/user.dto';
import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, Repository } from 'typeorm';
import {
  TELEMETRY_REDIS_KEY,
  TelemetryQueueData,
} from './constants/telemetry.data';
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
  private telemetryBatchSize: number;
  constructor(
    private readonly configService: ConfigService,
    private readonly deviceService: DeviceService,
    private readonly redisService: RedisService,
    private readonly ruleService: RuleService,
    private readonly telemetryBatchService: TelemetryBatchService,
    @InjectRepository(Telemetry)
    private readonly telemetryRepository: Repository<Telemetry>,
    @InjectRepository(DeviceLatestMetric)
    private readonly deviceLatestMetricRepository: Repository<DeviceLatestMetric>,
  ) {
    this.telemetryBatchSize = this.configService.get<number>(
      'TELEMETRY_BATCH_SIZE',
      500,
    );
  }

  /**
   * get data from DeviceLatestMetric or Telemetry object
   */
  private processTelemetryRawData(
    rawData: DeviceLatestMetric | Telemetry,
  ): number | string | boolean | Record<string, unknown> {
    if (rawData.valInt !== null && rawData.valInt !== undefined)
      return Number(rawData.valInt);
    else if (rawData.valDouble !== null && rawData.valDouble !== undefined)
      return rawData.valDouble;
    else if (rawData.valString !== null && rawData.valString !== undefined)
      return rawData.valString;
    else if (rawData.valBoolean !== null && rawData.valBoolean !== undefined)
      return rawData.valBoolean;
    else if (rawData.valJson !== null && rawData.valJson !== undefined)
      return rawData.valJson as Record<string, unknown>;
    throw new InternalServerErrorException('invalid data type input');
  }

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
    const data: TelemetryQueueData = {
      timestamp: new Date(),
      deviceId: payload.deviceId,
      data: payload.data,
    };
    const len = await this.redisService.rpush(TELEMETRY_REDIS_KEY, data);
    if (!len) {
      throw new InternalServerErrorException(
        'System busy, failed to buffer data',
      );
    } else if (len >= this.telemetryBatchSize) {
      this.telemetryBatchService.flushTelemetryBatch().catch((err) => {
        this.logger.error('Background batch flush failed', err);
      });
    }
    for (const [key, value] of Object.entries(data)) {
      await this.ruleService.checkHandleThreshold(
        payload.deviceId,
        TelemetryScopeEnum.TELEMETRY,
        key,
        value,
      );
    }
  }

  async getLatestTelemetryData(
    currentUser: CurrentUserDto,
    deviceId: string,
    metricName: string[],
  ): Promise<TelemetryHistoryData> {
    // TODO implement cached data (cached and fix data in batch insert delay)
    await this.deviceService.validateDeviceOwnership(deviceId, currentUser);
    const rawData: DeviceLatestMetric[] =
      await this.deviceLatestMetricRepository.find({
        where: {
          deviceId: deviceId,
          ...(metricName.length && { metricName: In(metricName) }),
        },
      });
    return rawData.reduce(
      (acc, item) => {
        const key = item.metricName;
        if (!acc[key]) {
          acc[key] = [];
        }
        const val = this.processTelemetryRawData(item);
        acc[key].push({
          timestamp: item.timestamp,
          value: val,
        });
        return acc;
      },
      {} as Record<string, { timestamp: Date; value: any }[]>,
    );
  }

  async getTelemetryHistory(
    currentUser: CurrentUserDto,
    queryData: GetTelemetryHistoryDto,
    deviceId: string,
  ): Promise<TelemetryHistoryData> {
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
        const val = this.processTelemetryRawData(item);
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
    const checkingData = this.processTelemetryRawData(latestTelmetry);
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
