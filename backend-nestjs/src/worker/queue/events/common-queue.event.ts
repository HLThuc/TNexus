import { CommonJobData } from '../constants/queue.data';

export class CommonJobEvent {
  constructor(public readonly data: CommonJobData) {}

  static readonly EVENT = 'common.job';
}
