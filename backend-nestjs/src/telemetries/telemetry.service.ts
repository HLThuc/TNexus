import { HttpException, HttpStatus, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Telemetry } from "./entities/telemetry.entity";
import { Repository } from "typeorm";
import { DeviceService } from "@/devices/device.service";
import { DeviceLatestMetric } from "./entities/device-latest-metric.entity";
import { TelemetrySimpleData } from "./telemetry.data";


@Injectable()
export class TelemetryService {
    constructor(
        private deviceService: DeviceService,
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

    async saveData(data: Record<string | number, any>, deviceId: number, userId: number): Promise<void> {
        const isValidDevice = await this.deviceService.validateDeviceOwnByUser(deviceId, userId);
        if (!isValidDevice) {
            throw new HttpException('Device not found or not owned by user', HttpStatus.FORBIDDEN);
        }
        let records: Partial<Telemetry>[] = [];
        const timeNow = new Date();
        for (const [key, value] of Object.entries(data)) {
            if (value === null || value === undefined) continue;
            const record: Partial<Telemetry> = {
                timestamp: timeNow,
                device_id: deviceId,
                metric_name: key,
            };
            if (typeof value === 'number') {
                if (Number.isInteger(value)) {
                    record.val_int = value;
                } else {
                    record.val_double = value;
                }
            } else if (typeof value === 'boolean') {
                record.val_boolean = value;
            } else if (typeof value === 'string') {
                record.val_string = value;
            } else if (typeof value === 'object') {
                record.val_json = value;
            }
            records.push(record);
        }
        if (records.length > 0) {
            await this.telemetryRepository.save(records);
            await this.deviceLatestMetricRepository.upsert(records, ['device_id', 'metric_name']);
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

    async getLatestMetricData(deviceId: number) {
        const rawData = await this.deviceLatestMetricRepository.find({
            where: {
                device_id: deviceId,
            }
        });

        return this.handleTelemetryData(rawData);
    }
}
