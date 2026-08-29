import { HttpException, HttpStatus, Injectable, InternalServerErrorException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Telemetry } from "./entities/telemetry.entity";
import { Repository } from "typeorm";
import { DeviceService } from "@/devices/device.service";
import { DeviceLatestMetric } from "./entities/device-latest-metric.entity";
import { TelemetrySimpleData } from "./telemetry.data";
import { RedisService } from "@/redis/redis.service";


@Injectable()
export class TelemetryService {
    constructor(
        private deviceService: DeviceService,
        private redisService: RedisService,
        @InjectRepository(Telemetry)
        private telemetryRepository: Repository<Telemetry>,
        @InjectRepository(DeviceLatestMetric)
        private deviceLatestMetricRepository: Repository<DeviceLatestMetric>,
    ) {}

    private async handleTelemetryData(rawData: Telemetry[] | DeviceLatestMetric[]): Promise<TelemetrySimpleData[]> {
        return rawData.map(item => {
            let value: any = null;

            if (item.val_int !== null && item.val_int !== undefined) value = Number(item.val_int);
            else if (item.val_double !== null && item.val_double !== undefined) value = item.val_double;
            else if (item.val_string !== null && item.val_string !== undefined) value = item.val_string;
            else if (item.val_boolean !== null && item.val_boolean !== undefined) value = item.val_boolean;
            else if (item.val_json !== null && item.val_json !== undefined) value = item.val_json;

            return {
                timestamp: item.timestamp,
                metricName: item.metric_name,
                value: value,
            };
        });
    }

    async saveData(data: Record<string, any>, deviceId: number, userId: number): Promise<void> {
        const isValidDevice = await this.deviceService.validateDeviceOwnByUser(deviceId, userId);
        if (!isValidDevice) {
            throw new HttpException('Device not found or not owned by user', HttpStatus.FORBIDDEN);
        }
        const success = await this.redisService.pushTelemetry(data, deviceId);
        if (!success) {
            throw new InternalServerErrorException('System busy, failed to buffer data');
        }
    }

    async getTelemetryData(deviceId: number): Promise<TelemetrySimpleData[]> {
        const rawData = await this.telemetryRepository.find({
            where: {
                device_id: deviceId,
            }
        });

        return this.handleTelemetryData(rawData);
    }

    async getLatestTelemetryData(deviceId: number): Promise<TelemetrySimpleData[]> {
        const rawData = await this.deviceLatestMetricRepository.find({
            where: {
                device_id: deviceId,
            }
        });

        return this.handleTelemetryData(rawData);
    }
}
