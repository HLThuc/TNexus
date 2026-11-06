import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAttributeTable1788326832055 implements MigrationInterface {
  name = 'CreateAttributeTable1788326832055';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE "public"."attribute_scope_enum" AS ENUM('CLIENT', 'SERVER', 'SHARED')`);
    await queryRunner.query(
      `CREATE TYPE "public"."attribute_value_type_enum" AS ENUM('INT', 'DOUBLE', 'STRING', 'BOOLEAN', 'JSON')`,
    );
    await queryRunner.query(`
            CREATE TABLE "attributes" (
                "device_id" bigint NOT NULL,
                "scope" "public"."attribute_scope_enum" NOT NULL,
                "key" varchar(64) NOT NULL,
                "value_type" "public"."attribute_value_type_enum" NOT NULL,
                "value" jsonb NOT NULL,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE DEFAULT NULL,
                "deleted_at" TIMESTAMP WITH TIME ZONE DEFAULT NULL,
                CONSTRAINT "PK_attributes_device_scope_key" PRIMARY KEY ("device_id", "scope", "key"),
                CONSTRAINT "FK_attributes_device_id"
                  FOREIGN KEY ("device_id") REFERENCES "devices"("id")
                  ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "attributes"`);
    await queryRunner.query(`DROP TYPE "public"."attribute_value_type_enum"`);
    await queryRunner.query(`DROP TYPE "public"."attribute_scope_enum"`);
  }
}
