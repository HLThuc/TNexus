import { MigrationInterface, QueryRunner } from "typeorm";

export class InitSchema1788171735497 implements MigrationInterface {
    name = 'InitSchema1788171735497'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."users_role_enum" AS ENUM('SUPPER_ADMIN', 'ADMIN', 'USER')`);
        await queryRunner.query(`CREATE TYPE "public"."users_status_enum" AS ENUM('ACTIVE', 'INACTIVE', 'SUSPENDED', 'FORCE_CHANGE')`);
        await queryRunner.query(`CREATE TABLE "users" ("id" BIGSERIAL NOT NULL, "parent_id" bigint, "email" character varying NOT NULL, "name" character varying NOT NULL, "password_hash" character varying NOT NULL, "role" "public"."users_role_enum" NOT NULL DEFAULT 'USER', "status" "public"."users_status_enum" NOT NULL DEFAULT 'ACTIVE', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "telemetries" ("timestamp" TIMESTAMP WITH TIME ZONE NOT NULL, "device_id" bigint NOT NULL, "metric_name" character varying NOT NULL, "val_int" bigint, "val_double" double precision, "val_string" text, "val_boolean" boolean, "val_json" jsonb, CONSTRAINT "PK_d1f28cb176c8bcfe65b36a0ec2d" PRIMARY KEY ("timestamp", "device_id", "metric_name"))`);
        await queryRunner.query(`CREATE TYPE "public"."devices_status_enum" AS ENUM('offline', 'online')`);
        await queryRunner.query(`CREATE TABLE "devices" ("id" BIGSERIAL NOT NULL, "user_id" bigint NOT NULL, "name" character varying NOT NULL, "token" character varying NOT NULL, "status" "public"."devices_status_enum" NOT NULL DEFAULT 'offline', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_653b03d2083d8c66240b8df066e" UNIQUE ("token"), CONSTRAINT "PK_b1514758245c12daf43486dd1f0" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "device_latest_metrics" ("device_id" bigint NOT NULL, "metric_name" character varying NOT NULL, "timestamp" TIMESTAMP WITH TIME ZONE NOT NULL, "val_int" bigint, "val_double" double precision, "val_string" text, "val_boolean" boolean, "val_json" jsonb, CONSTRAINT "PK_cb9fc4782bf707da9c0fd0357af" PRIMARY KEY ("device_id", "metric_name"))`);
        await queryRunner.query(`ALTER TABLE "users" ADD CONSTRAINT "FK_03b7ad8596195af69eb19034116" FOREIGN KEY ("parent_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "telemetries" ADD CONSTRAINT "FK_d4d598370926da7f549090d8c3a" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "devices" ADD CONSTRAINT "FK_5e9bee993b4ce35c3606cda194c" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "device_latest_metrics" ADD CONSTRAINT "FK_528cb79adfe7a52fca1ca17e686" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "device_latest_metrics" DROP CONSTRAINT "FK_528cb79adfe7a52fca1ca17e686"`);
        await queryRunner.query(`ALTER TABLE "devices" DROP CONSTRAINT "FK_5e9bee993b4ce35c3606cda194c"`);
        await queryRunner.query(`ALTER TABLE "telemetries" DROP CONSTRAINT "FK_d4d598370926da7f549090d8c3a"`);
        await queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT "FK_03b7ad8596195af69eb19034116"`);
        await queryRunner.query(`DROP TABLE "device_latest_metrics"`);
        await queryRunner.query(`DROP TABLE "devices"`);
        await queryRunner.query(`DROP TYPE "public"."devices_status_enum"`);
        await queryRunner.query(`DROP TABLE "telemetries"`);
        await queryRunner.query(`DROP TABLE "users"`);
        await queryRunner.query(`DROP TYPE "public"."users_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."users_role_enum"`);
    }

}
