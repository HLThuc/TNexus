import { RedisService } from "@/redis/redis.service";
import { Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { Telemetry } from "./entities/telemetry.entity";
import { InjectDataSource, InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { DeviceLatestMetric } from "./entities/device-latest-metric.entity";
import { TelemetryQueueData } from "./telemetry.data";
import { DataSource } from "typeorm/browser";


@Injectable()
export class TelemetryBatchService {
    private logger = new Logger(TelemetryBatchService.name);
    constructor(
        private redisService: RedisService,
        @InjectDataSource()
        private dataSource: DataSource,
        @InjectRepository(Telemetry)
        private telemetryRepository: Repository<Telemetry>,
        @InjectRepository(DeviceLatestMetric)
        private deviceLatestMetricRepository: Repository<DeviceLatestMetric>,
    ) {}

    private async saveProcessedBatchData(records: Partial<Telemetry>[]): Promise<void> {
        if (!records.length) return;
        const latestRecordsOnly = Object.values(
            records.reduce((acc, item) => {
                const key = `${item.deviceId}_${item.metricName}`;
                if (
                    !(key in acc) ||
                    (key in acc && acc[key]?.timestamp && acc[key].timestamp < item.timestamp!)
                ) {
                    acc[key] = item; // Override to get latest data
                }
                return acc;
            }, {} as Record<string, Partial<Telemetry>>)
        );

        await this.dataSource.transaction(async (manager) => {
            await manager.insert(Telemetry, records);
            await manager.upsert(DeviceLatestMetric, latestRecordsOnly, ['deviceId', 'metricName']);
        });
    }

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
                        deviceId: parsedData.deviceId,
                        metricName: key,
                    };
                    if (typeof value === 'number') {
                        if (Number.isInteger(value)) {
                            record.valInt = value;
                        } else {
                            record.valDouble = value;
                        }
                    } else if (typeof value === 'boolean') {
                        record.valBoolean = value;
                    } else if (typeof value === 'string') {
                        record.valString = value;
                    } else if (typeof value === 'object') {
                        record.valJson = value;
                    }
                    records.push(record);
                }
            });
            if (records.length > 0) {
                await this.saveProcessedBatchData(records);
                this.logger.log(` Successfully processed batch of ${records.length} telemetries.`);
            }
        } catch (error) {
            this.logger.error('Error processing telemetry batch from Redis', error);
        }
    }
}
