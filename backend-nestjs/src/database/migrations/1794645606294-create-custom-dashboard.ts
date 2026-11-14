import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCustomDashboard1794645606294 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
        CREATE TABLE "custom_dashboards" (
            "dashboard_id" bigint PRIMARY KEY NOT NULL,
            "custom_html" text,
            "updated_at" TIMESTAMP WITH TIME ZONE,
            CONSTRAINT "FK_custom_dashboards_dashboard_id"
                FOREIGN KEY ("dashboard_id")
                REFERENCES "dashboards" ("id")
                ON DELETE CASCADE ON UPDATE NO ACTION
        )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "custom_dashboards"`);
  }
}
