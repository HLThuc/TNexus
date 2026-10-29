import { Jsonb, MetricDataType } from '@/shared/data/common.data';
import { TelemetryBodyData } from '@/telemetry/constants/telemetry.data';
import { SaveAttributeDto } from '../dto/attribute.dto';

export enum AttributeScopeEnum {
  CLIENT = 'CLIENT',
  SERVER = 'SERVER',
  SHARED = 'SHARED',
}

export class AttributeSingleData {
  value!: MetricDataType;
  createdAt!: Date;
  updatedAt!: Date | null;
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
