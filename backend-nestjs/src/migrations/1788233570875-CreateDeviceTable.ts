import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateDeviceTable1788233570875 implements MigrationInterface {

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."devices_status_enum" AS ENUM('offline', 'online')`);
        await queryRunner.query(`
            CREATE TABLE "devices" (
                "id" BIGSERIAL NOT NULL,
                "user_id" bigint NOT NULL,
                "name" character varying NOT NULL,
                "token" character varying NOT NULL,
                "status" "public"."devices_status_enum" NOT NULL DEFAULT 'offline',
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "UQ_devices_token" UNIQUE ("token"),
                CONSTRAINT "PK_devices_id" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            ALTER TABLE "devices"
            ADD CONSTRAINT "FK_devices_user_id"
            FOREIGN KEY ("user_id") REFERENCES "users"("id")
            ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "devices" DROP CONSTRAINT "FK_devices_user_id"`);
        await queryRunner.query(`DROP TABLE "devices"`);
        await queryRunner.query(`DROP TYPE "public"."devices_status_enum"`);
    }

}
