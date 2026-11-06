import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDashboardTable1793934922571 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
        CREATE TABLE dashboards (
            "user_id" bigint PRIMARY KEY NOT NULL,
            "name"
        )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE dashboards`);
  }
}
