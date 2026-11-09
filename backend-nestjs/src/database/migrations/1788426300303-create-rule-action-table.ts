import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateRuleActionTable1788426300303 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."rule_action_type_enum" AS ENUM('SET_DATA', 'DELAY', 'NOTIFICATION', 'NONE')`,
    );
    await queryRunner.query(`
            CREATE TABLE "rule_actions" (
                "rule_id" bigint NOT NULL,
                "execution_order" smallint NOT NULL,
                "action_type" "public"."rule_action_type_enum" NOT NULL,
                "sub_condition" jsonb,
                "action_config" jsonb,
                PRIMARY KEY ("rule_id", "execution_order"),
                CONSTRAINT "FK_rule_action_rule_id" FOREIGN KEY ("rule_id")
                    REFERENCES "rules"("id")
                    ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);
    await queryRunner.query(`CREATE INDEX "IDX_rule_actions_rule_id" ON "rule_actions" ("rule_id")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "rule_actions"`);
    await queryRunner.query(`DROP TYPE "public"."rule_action_type_enum"`);
  }
}
