import { RedisService } from "@/redis/redis.service";
import { Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { Telemetry } from "./entities/telemetry.entity";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { DeviceLatestMetric } from "./entities/device-latest-metric.entity";
import { TelemetryQueueData } from "./telemetry.data";


@Injectable()
export class TelemetryBatchService {
    private logger = new Logger(TelemetryBatchService.name);
    constructor(
        private redisService: RedisService,
        @InjectRepository(Telemetry)
        private telemetryRepository: Repository<Telemetry>,
        @InjectRepository(DeviceLatestMetric)
        private deviceLatestMetricRepository: Repository<DeviceLatestMetric>,
    ) {}

    @Cron('*/1 * * * * *')
    async processBatch() {
        const rawData = await this.redisService.popTelemetryBatch();
        if (rawData.length === 0) return;
        let records: Partial<Telemetry>[] = [];
        try {
            rawData.forEach(data => {
                const parsedData: TelemetryQueueData = JSON.parse(data);
                for (const [key, value] of Object.entries(parsedData.data)) {
                    if (value === null || value === undefined) continue;
                    const record: Partial<Telemetry> = {
                        timestamp: parsedData.timestamp,
                        device_id: parsedData.deviceId,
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
            });
            if (records.length > 0) {
                await this.telemetryRepository.insert(records);
                await this.deviceLatestMetricRepository.upsert(records, ['device_id', 'metric_name']);
                this.logger.log(` Successfully processed batch of ${records.length} telemetries.`);
            }
        } catch (error) {
            this.logger.error('Error processing telemetry batch from Redis', error);
        }
    }
}
