import { HttpException, HttpStatus, Injectable, InternalServerErrorException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Telemetry } from "./entities/telemetry.entity";
import { In, Repository } from "typeorm";
import { DeviceService } from "@/devices/device.service";
import { DeviceLatestMetric } from "./entities/device-latest-metric.entity";
import { TelemetrySimpleData } from "./telemetry.data";
import { RedisService } from "@/redis/redis.service";
import { saveTelemetryDto } from "./telemetry.dto";
import { CurrentUserDto } from "@/users/user.dto";
import { UserService } from "@/users/user.service";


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

    private async handleTelemetryData(rawData: Telemetry[] | DeviceLatestMetric[]): Promise<TelemetrySimpleData[]> {
        return rawData.map(item => {
            let value: any = null;

            if (item.valInt !== null && item.valInt !== undefined) value = Number(item.valInt);
            else if (item.valDouble !== null && item.valDouble !== undefined) value = item.valDouble;
            else if (item.valString !== null && item.valString !== undefined) value = item.valString;
            else if (item.valBoolean !== null && item.valBoolean !== undefined) value = item.valBoolean;
            else if (item.valJson !== null && item.valJson !== undefined) value = item.valJson;

            return {
                timestamp: item.timestamp,
                metricName: item.metricName,
                value: value,
            };
        });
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

    async getTelemetryData(deviceId: string): Promise<TelemetrySimpleData[]> {
        const rawData = await this.telemetryRepository.find({
            where: {
                deviceId: deviceId,
            }
        });

        return this.handleTelemetryData(rawData);
    }

    async getLatestTelemetryData(
        currentUser: CurrentUserDto,
        deviceId: string,
        metricName: string[],
    ): Promise<TelemetrySimpleData[]> {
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
        return this.handleTelemetryData(rawData);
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
        const res = await this.telemetryRepository.delete({
            deviceId: deviceId,
            metricName: In(metricName),
        });
        if (res.affected === 0) {
            throw new HttpException('Delete Telemetry Failed', HttpStatus.BAD_REQUEST);
        }
    }
}
