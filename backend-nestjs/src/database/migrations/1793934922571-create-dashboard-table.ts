import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDashboardTable1793934922571 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
        CREATE TABLE dashboards (
            "user_id" bigint PRIMARY KEY NOT NULL,
            "name" character varying(150) NOT NULL,
            "is_custom" boolean NOT NULL,
            "preset_config" jsonb,
            "custom_html" text,
            "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            "updated_at" TIMESTAMP WITH TIME ZONE,
            "deleted_at" TIMESTAMP WITH TIME ZONE,
            CONSTRAINT "FK_dashboards_user_id" FOREIGN KEY ("user_id")
              REFERENCES "users" ("id")
              ON DELETE CASCADE ON UPDATE NO ACTION,
            CONSTRAINT "CHK_dashboards_type" CHECK (
              ("is_custom" = FALSE AND "preset_config" IS NOT NULL) OR 
              ("is_custom" = TRUE AND "custom_html" IS NOT NULL)
            )
        )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE dashboards`);
  }
}
