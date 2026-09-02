import { RedisService } from "@/redis/redis.service";
import { Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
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
            // await manager.upsert(DeviceLatestMetric, latestRecordsOnly, ['deviceId', 'metricName']);
            await manager
                .createQueryBuilder()
                .insert()
                .into(DeviceLatestMetric)
                .values(latestRecordsOnly)
                .orUpdate(
                    [
                        'timestamp', 
                        'val_int', 
                        'val_double', 
                        'val_string', 
                        'val_boolean', 
                        'val_json', 
                        'deleted_at'
                    ],
                    [
                        'device_id', 
                        'metric_name'
                    ],
                    {
                        overwriteCondition: {
                            // only override if this metric name has not deleted
                            where: `
                                EXCLUDED.timestamp > device_latest_metrics.timestamp 
                                AND (
                                device_latest_metrics.deleted_at IS NULL 
                                OR EXCLUDED.timestamp > device_latest_metrics.deleted_at
                                )
                            `,
                        }
                    },
                )
                .execute();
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
                    const valueType = typeof value;
                    if (valueType === 'number') {
                        if (Number.isInteger(value)) {
                            record.valInt = value;
                        } else {
                            record.valDouble = value;
                        }
                    } else if (valueType === 'boolean') {
                        record.valBoolean = value;
                    } else if (valueType === 'string') {
                        record.valString = value;
                    } else if (valueType === 'object') {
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

    @Cron(CronExpression.EVERY_DAY_AT_3AM)
    async handlePurgeDeletedLatestMetrics() {
        const PURGE_THRESHOLD_DAYS = 7; // Soft-deleted 7 days ago.
        const thresholdDate = new Date();
        thresholdDate.setDate(thresholdDate.getDate() - PURGE_THRESHOLD_DAYS);

        // Hard delete from DB
        const result = await this.deviceLatestMetricRepository
            .createQueryBuilder()
            .delete()
            .from(DeviceLatestMetric)
            .where('deleted_at IS NOT NULL')
            .andWhere('deleted_at <= :thresholdDate', { thresholdDate })
            .execute();

        if (result.affected) {
            this.logger.log(`Purged ${result.affected} soft-deleted metrics from device_latest_metrics.`);
        }
    }
}
