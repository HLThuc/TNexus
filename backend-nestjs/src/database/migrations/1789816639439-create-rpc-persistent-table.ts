import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateRpcPersistentTable1789816639439 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."rpc_persistent_status_enum" 
      AS ENUM('SUCCESSFUL', 'QUEUED', 'EXPIRED', 'FAILED', 'PROCESSING')`,
    );
    await queryRunner.query(`
        CREATE TABLE "rpc_persistent" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "device_id" bigint NOT NULL,
            "status" "public"."rpc_persistent_status_enum" NOT NULL,
            "is_two_way" boolean NOT NULL,
            "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL,
            "timeout" int NOT NULL,
            "request" jsonb NOT NULL,
            "response" jsonb,
            "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            "updated_at" TIMESTAMP WITH TIME ZONE DEFAULT NULL,
            CONSTRAINT "FK_rpc_persistent_device_id" FOREIGN KEY ("device_id")
                REFERENCES "devices"("id")
                ON DELETE CASCADE ON UPDATE NO ACTION
        )
    `);
    await queryRunner.query('CREATE INDEX "IDX_rpc_persistent_device_id" ON "rpc_persistent" ("device_id")');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "rpc_persistent"`);
    await queryRunner.query(`DROP TYPE "public"."rpc_persistent_status_enum"`);
  }
}
