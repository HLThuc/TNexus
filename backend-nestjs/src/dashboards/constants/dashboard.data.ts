import { CreateDashboardDto } from '../dto/dashboard.dto';

export type CreateDashboardData = InstanceType<typeof CreateDashboardDto>;

export enum DashboardButtonEnum {
  TOGGLE_BUTTON = 'TOGGLE_BUTTON',
  SINGLE_PRESS_BUTTON = 'SINGLE_PRESS_BUTTON',
  SWITCH_BUTTON = 'SWITCH_BUTTON',
  SIGNAL_LED = 'SIGNAL_LED',
  TEXT_SWITCH = 'TEXT_SWITCH',
  VALUE_TABLE = 'VALUE_TABLE',
  SEND_VALUE = 'SEND_VALUE',
}

export enum DashboardTargetScope {
  TELEMETRY = 'TELEMETRY',
  CLIENT_ATTRIBUTE = 'CLIENT_ATTRIBUTE',
  SERVER_ATTRIBUTE = 'SERVER_ATTRIBUTE',
  SHARED_ATTRIBUTE = 'SHARED_ATTRIBUTE',
  RPC = 'RPC',
}

export enum DashboardTargetWithoutRpcScope {
  TELEMETRY = 'TELEMETRY',
  CLIENT_ATTRIBUTE = 'CLIENT_ATTRIBUTE',
  SERVER_ATTRIBUTE = 'SERVER_ATTRIBUTE',
  SHARED_ATTRIBUTE = 'SHARED_ATTRIBUTE',
}
