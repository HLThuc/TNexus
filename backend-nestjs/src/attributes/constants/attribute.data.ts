import { Jsonb } from '@/shared/data/common.data';
import { TelemetryBodyData } from '@/telemetry/constants/telemetry.data';
import { SaveAttributeDto } from '../dto/attribute.dto';

export enum AttributeScopeEnum {
  CLIENT = 'CLIENT',
  SERVER = 'SERVER',
  SHARED = 'SHARED',
}

export enum AttributeTypeEnum {
  INT = 'INT',
  DOUBLE = 'DOUBLE',
  STRING = 'STRING',
  BOOLEAN = 'BOOLEAN',
  JSON = 'JSON',
}

export class AttributeSingleData {
  value!: any;
  createdAt!: Date;
  updatedAt!: Date;
}

export type AttributeData = Record<string, AttributeSingleData>;

export type SaveAttributeType = InstanceType<typeof SaveAttributeDto>;
export type SharedAtUpdateData = {
  deviceToken: string;
  data: TelemetryBodyData;
};

export type SendRpcData = {
  topic: string;
  data: Jsonb;
};
