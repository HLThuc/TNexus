import { JobsOptions, Queue } from 'bullmq';

export type CommonJobData = {
  name: string;
  data: unknown;
  opts?: JobsOptions;
  callback?: (queue: Queue) => boolean | Promise<boolean>;
};
