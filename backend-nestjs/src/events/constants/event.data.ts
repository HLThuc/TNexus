import { Jsonb } from '@/shared/data/common.data';
import { GetEventDto } from '../dto/event.dto';
import { Event } from '../entities/event.entity';

export enum EventTypeEnum {
  DEVICE_ONLINE = 'DEVICE_ONLINE',
  DEVICE_OFFLINE = 'DEVICE_OFFLINE',
  RULE_TRIGGERED = 'RULE_TRIGGERED',
  RULE_ERROR = 'RULE_ERROR',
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

export enum EventFilterEnum {
  ALL = 'ALL',
  IS_READ = 'IS_READ',
  NOT_READ = 'NOT_READ',
}

export type GetEventResponseData = InstanceType<typeof Event> & {
  isRead: boolean;
};

export type GetEventResponse = {
  data: GetEventResponseData[];
  count: number;
  finalEventId: string | null;
};
