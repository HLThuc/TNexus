import { Jsonb } from '@/shared/data/common.data';
import { GetEventDto } from '../dto/event.dto';

export enum EventTypeEnum {
  DEVICE_ONLINE = 'DEVICE_ONLINE',
  DEVICE_OFFLINE = 'DEVICE_OFFLINE',
  RULE_TRIGGERED = 'RULE_TRIGGERED',
  ALARM_RAISED = 'ALARM_RAISED',
  USER_CREATED = 'USER_CREATED',
  USER_DELETED = 'USER_DELETED',
}

export enum EventStatusEnum {
  ACTIVE = 'ACTIVE',
  CLEARED = 'CLEARED',
}

export type GetEvent = InstanceType<typeof GetEventDto>;

export type EventData = {
  type: EventTypeEnum;
  status: EventStatusEnum;
  detail: Jsonb | null;
  message: string;
};
