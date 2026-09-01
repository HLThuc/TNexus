import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateTelemetryTable1788233755854 implements MigrationInterface {

    public async up(queryRunner: QueryRunner): Promise<void> {
        //active extension timescaleDB
        await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE;`);
        await queryRunner.query(`
            CREATE TABLE "telemetries" (
                "timestamp" TIMESTAMP WITH TIME ZONE NOT NULL,
                "device_id" bigint NOT NULL,
                "metric_name" character varying NOT NULL,
                "val_int" bigint,
                "val_double" double precision,
                "val_string" text,
                "val_boolean" boolean,
                "val_json" jsonb,
                CONSTRAINT "PK_telemetries_ts_dv_mn" PRIMARY KEY ("timestamp", "device_id", "metric_name")
            )
        `);
        await queryRunner.query(`SELECT create_hypertable('telemetries', 'timestamp', if_not_exists => TRUE);`);
        // schedule delete old data
        await queryRunner.query(`SELECT add_retention_policy('telemetries', INTERVAL '30 days', if_not_exists => TRUE);`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`SELECT remove_retention_policy('telemetries', if_exists => TRUE);`);
        await queryRunner.query(`DROP TABLE "telemetries"`);
    }

}
