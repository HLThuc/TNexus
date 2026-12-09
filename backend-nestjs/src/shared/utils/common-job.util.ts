import { EventEmitter2 } from '@nestjs/event-emitter';
import { JobsOptions, Queue } from 'bullmq';

export const CommonJobName = {
  DEVICE_STATUS: 'device:status',
  RPC_PERSISTENT: 'rpc:persistent',
} as const;

export type CommonJobName = (typeof CommonJobName)[keyof typeof CommonJobName];

export class CommonJobUtil {
  static readonly event = 'common-job';
  static addJob(
    eventEmitter: EventEmitter2,
    name: CommonJobName,
    data: unknown,
    opts?: JobsOptions,
    callback?: (queue: Queue) => boolean | Promise<boolean>,
  ) {
    eventEmitter.emit(CommonJobUtil.event, name, data, opts, callback);
  }
}
