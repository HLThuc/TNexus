import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Telemetry } from "./entities/telemetry.entity";
import { Repository } from "typeorm";


@Injectable()
export class TelemetryService {
    constructor(
        @InjectRepository(Telemetry)
        private telemetryRepository: Repository<Telemetry>,
    ) {}

    // async saveData() {
    //     for (const [key, value] of Object.entries(payload.metrics)) {
    //         if (value === null || value === undefined) continue;

    //         const record: Partial<Telemetry> = {
    //             timestamp: payload.timestamp,
    //             deviceId: payload.deviceId,
    //             metricName: key,
    //         };

    //         if (typeof value === 'number') {
    //             if (Number.isInteger(value)) {
    //             record.valInt = value; // Đẩy vào cột Số Nguyên
    //             } else {
    //             record.valDouble = value; // Đẩy vào cột Số Thực
    //             }
    //         } else if (typeof value === 'boolean') {
    //             record.valBoolean = value;
    //         } else if (typeof value === 'string') {
    //             record.valString = value;
    //         } else if (typeof value === 'object') {
    //             record.valJson = value;
    //         }

    //         records.push(record);
    //     }
    // }

    async getLatestMetrics(deviceId: number) {
        const rawData = await this.telemetryRepository.find({
            where: {
                device_id: deviceId,
            }
        });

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
}
