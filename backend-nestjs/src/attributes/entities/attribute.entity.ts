import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryColumn, UpdateDateColumn } from "typeorm";
import { AttributeScopeEnum, AttributeTypeEnum } from "../attribute.data";
import { Device } from "@/devices/entities/device.entity";

@Entity('attributes')
export class Attribute {
    @PrimaryColumn({ name: 'device_id', type: 'bigint' })
    deviceId!: string;

    @PrimaryColumn({ type: 'enum', enum: AttributeScopeEnum })
    scope!: AttributeScopeEnum;

    @PrimaryColumn({ type: 'text' })
    key!: string;

    @Column({ name: 'value_type', type: 'enum', enum: AttributeTypeEnum })
    valueType!: AttributeTypeEnum;

    @Column({ type: 'jsonb' })
    value!: Record<string, any>;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt!: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt!: Date;

    @ManyToOne(() => Device, (device) => device.attributes, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'device_id' })
    device!: Device;
}
