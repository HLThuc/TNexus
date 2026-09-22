import { TelemetryBodyData } from '@/telemetry/constants/telemetry.data';
import { rpcRequestDto } from '../dto/rpc.dto';

export type RpcPendingRequest = {
  resolve: (data: any) => void;
  reject: (reason: any) => void;
  timer: NodeJS.Timeout;
};

export enum RpcTypeEnum {
  ONEWAY = 'one-way',
  TWOWAY = 'two-way',
}

export type RpcRequest = InstanceType<typeof rpcRequestDto>;

export enum RpcPersistentStatusEnum {
  SUCCESSFUL = 'SUCCESSFUL',
  EXPIRED = 'EXPIRED',
  QUEUED = 'QUEUED',
  FAILED = 'FAILED',
  PROCESSING = 'PROCESSING',
}

export type rpcPersIdRq = {
  id: string;
  request: TelemetryBodyData;
};

export type NewestRpcPersistent = {
  /**
   * expire time of newest rpc persistent
   */
  exp: number;
  /**
   * count of total queued rpc persistent of a device
   */
  count: number;
};

export type RpcPersistentUpdateReturn = [rpcPersIdRq[], number];
