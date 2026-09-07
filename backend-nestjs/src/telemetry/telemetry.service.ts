import { DeviceService } from '@/devices/device.service';
import { RedisService } from '@/redis/redis.service';
import { MetricDataType } from '@/shared/data/common.data';
import { CompareOperatorEnum, OrderByEnum } from '@/shared/data/common.enum';
import { compareTelemetryData } from '@/shared/utils/compare.util';
import { CurrentUserDto } from '@/users/dto/user.dto';
import { UserService } from '@/users/user.service';
import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, Repository } from 'typeorm';
import {
  GetTelemetryHistoryDto,
  saveTelemetryDto,
  TelemetryHistoryData,
} from './dto/telemetry.dto';
import { DeviceLatestMetric } from './entities/device-latest-metric.entity';
import { Telemetry } from './entities/telemetry.entity';

@Injectable()
export class TelemetryService {
  constructor(
    private deviceService: DeviceService,
    private redisService: RedisService,
    private userService: UserService,
    @InjectRepository(Telemetry)
    private telemetryRepository: Repository<Telemetry>,
    @InjectRepository(DeviceLatestMetric)
    private deviceLatestMetricRepository: Repository<DeviceLatestMetric>,
  ) {}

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
    const success = await this.redisService.pushTelemetry(
      payload.data,
      payload.deviceId,
    );
    if (!success) {
      throw new InternalServerErrorException(
        'System busy, failed to buffer data',
      );
    }
  }

  async getLatestTelemetryData(
    currentUser: CurrentUserDto,
    deviceId: string,
    metricName: string[],
  ): Promise<TelemetryHistoryData> {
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
  ): Promise<void> {
    await this.deviceService.validateDeviceOwnership(deviceId, currentUser);
    const res = await this.deviceLatestMetricRepository.delete({
      deviceId: deviceId,
      metricName: In(metricName),
    });
    if (res.affected === 0) {
      throw new HttpException(
        'Delete Telemetry Failed',
        HttpStatus.BAD_REQUEST,
      );
    }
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
      throw new InternalServerErrorException(
        `threshold telemetry not found: ${deviceId}-${metricName}`,
      );
    }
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
