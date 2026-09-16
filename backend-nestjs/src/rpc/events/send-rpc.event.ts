import { SendRpcData } from '@/attributes/constants/attribute.data';

export class SendRpcEvent {
  constructor(public readonly data: SendRpcData) {}

  static readonly EVENT = 'send-rpc';
}
