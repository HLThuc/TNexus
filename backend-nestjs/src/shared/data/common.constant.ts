import { WeekDay } from '@/rules/constants/rule.data';

export const WEEKDAY_MAP: Record<WeekDay, number> = {
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
  SUNDAY: 0,
};

export enum ExceptionMessages {
  WRONG_EMAIL_PASSWORD = 'wrong email or password',
}
