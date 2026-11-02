import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateUserEventPointers1793594536881 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
        CREATE TABLE user_event_pointers (
            "user_id" bigint PRIMARY KEY NOT NULL,
            "last_event_id" bigint NOT NULL,
            CONSTRAINT "FK_user_event_pointers_user_id" FOREIGN KEY ("user_id")
                REFERENCES "users"("id")
                ON DELETE CASCADE ON UPDATE NO ACTION
        )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "user_event_pointers"`);
  }
}
