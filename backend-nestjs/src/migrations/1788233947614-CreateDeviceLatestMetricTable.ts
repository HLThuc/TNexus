import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateDeviceLatestMetricTable1788233947614 implements MigrationInterface {

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "device_latest_metrics" (
                "device_id" bigint NOT NULL,
                "metric_name" character varying NOT NULL,
                "timestamp" TIMESTAMP WITH TIME ZONE NOT NULL,
                "val_int" bigint,
                "val_double" double precision,
                "val_string" text,
                "val_boolean" boolean,
                "val_json" jsonb,
                "deleted_at" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "PK_dv_latest_metric_dv_mn" PRIMARY KEY ("device_id", "metric_name")
            )
        `);
        await queryRunner.query(`
            ALTER TABLE "device_latest_metrics"
            ADD CONSTRAINT "FK_dv_latest_metric_dv_id"
            FOREIGN KEY ("device_id") REFERENCES "devices"("id")
            ON DELETE CASCADE ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            CREATE INDEX "IDX_device_latest_metrics_deleted_at" 
            ON "device_latest_metrics" ("deleted_at") 
            WHERE "deleted_at" IS NOT NULL
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_device_latest_metrics_deleted_at"`);
        await queryRunner.query(`ALTER TABLE "device_latest_metrics" DROP CONSTRAINT "FK_dv_latest_metric_dv_id"`);
        await queryRunner.query(`DROP TABLE "device_latest_metrics"`);
    }

}
