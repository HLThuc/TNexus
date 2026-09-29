import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateUserDeviceEventTable1790659563415 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
        CREATE TABLE "user_device_events" (
            "user_id" bigint NOT NULL,
            "device_event_id" bigint NOT NULL,
            "is_read" boolean NOT NULL DEFAULT FALSE,
            "timestamp" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
            CONSTRAINT "PK_user_device_events" PRIMARY KEY ("user_id", "device_event_id"),
            CONSTRAINT "FK_user_device_events_user_id" FOREIGN KEY ("user_id")
              REFERENCES "users"("id")
              ON DELETE CASCADE ON UPDATE NO ACTION,
            CONSTRAINT "FK_user_device_events_device_event_id" FOREIGN KEY ("device_event_id")
              REFERENCES "device_events"("id")
              ON DELETE CASCADE ON UPDATE NO ACTION,
            CONSTRAINT "UQ_user_id_device_event_id" UNIQUE ("user_id", "device_event_id")
        )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_device_events_user_id" ON "user_device_events" ("user_id")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "user_device_events"`);
  }
}
