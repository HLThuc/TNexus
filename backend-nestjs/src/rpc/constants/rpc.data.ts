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
}
