import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePresetDashboard1794645600865 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
        CREATE TABLE "preset_dashboards" (
            "dashboard_id" bigint PRIMARY KEY NOT NULL,
            "preset_config" jsonb,
            "updated_at" TIMESTAMP WITH TIME ZONE,
            CONSTRAINT "FK_preset_dashboards_dashboard_id"
                FOREIGN KEY ("dashboard_id")
                REFERENCES "dashboards" ("id")
                ON DELETE CASCADE ON UPDATE NO ACTION
        )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "preset_dashboards"`);
  }
}
