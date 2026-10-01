import { WeekDay } from '@/rules/constants/rule.data';
import { JobsOptions, Queue } from 'bullmq';

export const WEEKDAY_MAP: Record<WeekDay, number> = {
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
  SUNDAY: 0,
};

export type CommonJobData = {
  name: string;
  data: unknown;
  opts?: JobsOptions;
  callback?: (queue: Queue) => boolean | Promise<boolean>;
};
