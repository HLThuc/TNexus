import { MigrationInterface, QueryRunner } from "typeorm";

export class InitSchema1787845850792 implements MigrationInterface {
    name = 'InitSchema1787845850792'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "users" ("id" BIGSERIAL NOT NULL, "email" character varying NOT NULL, "name" character varying NOT NULL, "password_hash" character varying NOT NULL, "role" character varying NOT NULL DEFAULT 'user', "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "telemetries" ("timestamp" TIMESTAMP WITH TIME ZONE NOT NULL, "device_id" bigint NOT NULL, "metric_name" character varying NOT NULL, "val_int" bigint, "val_double" double precision, "val_string" text, "val_boolean" boolean, "val_json" jsonb, CONSTRAINT "PK_d1f28cb176c8bcfe65b36a0ec2d" PRIMARY KEY ("timestamp", "device_id", "metric_name"))`);
        await queryRunner.query(`CREATE TYPE "public"."devices_status_enum" AS ENUM('offline', 'online')`);
        await queryRunner.query(`CREATE TABLE "devices" ("id" BIGSERIAL NOT NULL, "user_id" bigint NOT NULL, "name" character varying NOT NULL, "token" character varying NOT NULL, "status" "public"."devices_status_enum" NOT NULL DEFAULT 'offline', "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_653b03d2083d8c66240b8df066e" UNIQUE ("token"), CONSTRAINT "PK_b1514758245c12daf43486dd1f0" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "telemetries" ADD CONSTRAINT "FK_d4d598370926da7f549090d8c3a" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "devices" ADD CONSTRAINT "FK_5e9bee993b4ce35c3606cda194c" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "devices" DROP CONSTRAINT "FK_5e9bee993b4ce35c3606cda194c"`);
        await queryRunner.query(`ALTER TABLE "telemetries" DROP CONSTRAINT "FK_d4d598370926da7f549090d8c3a"`);
        await queryRunner.query(`DROP TABLE "devices"`);
        await queryRunner.query(`DROP TYPE "public"."devices_status_enum"`);
        await queryRunner.query(`DROP TABLE "telemetries"`);
        await queryRunner.query(`DROP TABLE "users"`);
    }

}
