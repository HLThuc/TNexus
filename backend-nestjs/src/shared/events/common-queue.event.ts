import { CommonJobData } from '../data/common.constant';

export class CommonJobEvent {
  constructor(public readonly data: CommonJobData) {}

  static readonly EVENT = 'common.job';
}
