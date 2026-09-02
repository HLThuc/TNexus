import { ForbiddenException, HttpException, HttpStatus, Injectable, InternalServerErrorException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Telemetry } from "./entities/telemetry.entity";
import { Between, In, Repository } from "typeorm";
import { DeviceService } from "@/devices/device.service";
import { DeviceLatestMetric } from "./entities/device-latest-metric.entity";
import { RedisService } from "@/redis/redis.service";
import { GetTelemetryHistoryDto, saveTelemetryDto, TelemetryHistoryData, TelemetryHistorySingleData } from "./telemetry.dto";
import { CurrentUserDto } from "@/users/user.dto";
import { UserService } from "@/users/user.service";
import { OrderByEnum } from "@/shared/data/common.enum";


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

    private processTelemetryRawData(rawData: any): any {
        if (rawData.valInt !== null && rawData.valInt !== undefined) return Number(rawData.valInt);
        else if (rawData.valDouble !== null && rawData.valDouble !== undefined) return rawData.valDouble;
        else if (rawData.valString !== null && rawData.valString !== undefined) return rawData.valString;
        else if (rawData.valBoolean !== null && rawData.valBoolean !== undefined) return rawData.valBoolean;
        else if (rawData.valJson !== null && rawData.valJson !== undefined) return rawData.valJson;
    }

    async saveData(payload: saveTelemetryDto, currentUser: CurrentUserDto): Promise<void> {
        const device = await this.deviceService.validateAndGetDevice(payload.deviceId);
        if (device.userId !== currentUser.id) {
            await this.userService.verifyCurrentUserHasAuthorityFoTargetUser(currentUser.role, device.userId);
        }
        const success = await this.redisService.pushTelemetry(payload.data, payload.deviceId);
        if (!success) {
            throw new InternalServerErrorException('System busy, failed to buffer data');
        }
    }

    async getLatestTelemetryData(
        currentUser: CurrentUserDto,
        deviceId: string,
        metricName: string[],
    ): Promise<TelemetryHistoryData> {
        const device = await this.deviceService.validateAndGetDevice(deviceId);
        if (device.userId !== currentUser.id) {
            await this.userService.verifyCurrentUserHasAuthorityFoTargetUser(currentUser.role, device.userId);
        }
        const rawData: DeviceLatestMetric[] = await this.deviceLatestMetricRepository.find({
            where: {
                deviceId: deviceId,
                ...(metricName.length && { metricName: In(metricName) }),
            },
        });
        return rawData.reduce((acc, item) => {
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
        }, {} as Record<string, { timestamp: Date; value: any }[]>);
    }

    async getTelemetryHistory(
        currentUser: CurrentUserDto,
        queryData: GetTelemetryHistoryDto,
    ): Promise<TelemetryHistoryData> {
        if (queryData.startTs >= queryData.endTs) {
            throw new ForbiddenException('endTs must greater than startTs');
        }
        const device = await this.deviceService.validateAndGetDevice(queryData.deviceId);
        if (device.userId !== currentUser.id) {
            await this.userService.verifyCurrentUserHasAuthorityFoTargetUser(currentUser.role, device.userId);
        }
        let metricNames = queryData.key || [];
        if (metricNames.length) {
            // filter to remove deleted metric name in this device
            const res = await this.deviceLatestMetricRepository
                .createQueryBuilder()
                .select('metric_name')
                .where('device_id = :deviceId', { deviceId: queryData.deviceId })
                .andWhere('metric_name IN (:...metricNames)', { metricNames })
                .andWhere('deleted_at IS NULL')
                .getRawMany();
            metricNames = res.map(item => item.metric_name);
        }
        const rawData = await this.telemetryRepository.find({
            where: {
                deviceId: queryData.deviceId,
                ...(metricNames.length && { metricName: In(metricNames) }),
                timestamp: Between(new Date(queryData.startTs), new Date(queryData.endTs)),
            },
            take: queryData.limit || 500,
            order: {
                timestamp: queryData.orderBy || OrderByEnum.ASC
            }
        });
        return rawData.reduce((acc, item) => {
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
        }, {} as Record<string, { timestamp: Date; value: any }[]>);
    }

    async deleteTelemetryData(
        currentUser: CurrentUserDto,
        deviceId: string,
        metricName: string[],
    ): Promise<void> {
        const device = await this.deviceService.validateAndGetDevice(deviceId);
        if (device.userId !== currentUser.id) {
            await this.userService.verifyCurrentUserHasAuthorityFoTargetUser(currentUser.role, device.userId);
        }
        const res = await this.deviceLatestMetricRepository.delete({
            deviceId: deviceId,
            metricName: In(metricName),
        });
        if (res.affected === 0) {
            throw new HttpException('Delete Telemetry Failed', HttpStatus.BAD_REQUEST);
        }
    }
}
