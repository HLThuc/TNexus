import { WeekDay } from '@/rules/constants/rule.data';
import { BadRequestException, InternalServerErrorException } from '@nestjs/common';
import { ClassConstructor, plainToInstance } from 'class-transformer';
import { isEnum, validateSync } from 'class-validator';
import { ExceptionMessages } from '../data/common.constant';
import { Jsonb, MetricDataType } from '../data/common.data';
import { DataTypeEnum } from '../data/common.enum';

export function isPlainObject(value: unknown): value is Record<string, any> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof Buffer) &&
    !(value instanceof Date) &&
    Object.prototype.toString.call(value) === '[object Object]'
  );
}

export function isNullableJsonb(value: unknown): value is Jsonb | null {
  const vType = typeof value;
  return (
    value === null ||
    isPlainObject(value) ||
    vType === 'bigint' ||
    vType === 'boolean' ||
    vType === 'number' ||
    vType === 'string'
  );
}

export function isJsonb(value: unknown): value is Jsonb {
  const vType = typeof value;
  return isPlainObject(value) || vType === 'bigint' || vType === 'boolean' || vType === 'number' || vType === 'string';
}

export const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function getDataType(data: unknown): DataTypeEnum {
  const dataType = typeof data;
  if (dataType === 'boolean') return DataTypeEnum.BOOLEAN;
  if (dataType === 'string') return DataTypeEnum.STRING;
  if (dataType === 'number') {
    if (Number.isInteger(data)) return DataTypeEnum.INT;
    return DataTypeEnum.DOUBLE;
  }
  if (Array.isArray(data) || isPlainObject(data)) return DataTypeEnum.JSON;
  if (data === null) return DataTypeEnum.NULL;
  throw new InternalServerErrorException(ExceptionMessages.INVALID_DATA_TYPE.replace('{data}', JSON.stringify(data)));
}

export function parseDataType(data: unknown, dataType: DataTypeEnum): MetricDataType {
  if (dataType === DataTypeEnum.STRING) return data as string;
  if (dataType === DataTypeEnum.BOOLEAN) return data === 'true' || data === true;
  if (dataType === DataTypeEnum.DOUBLE || dataType === DataTypeEnum.INT) return Number(data);
  if (dataType === DataTypeEnum.JSON) {
    try {
      return JSON.parse(data as string) as Record<string, unknown>;
    } catch (err) {
      console.error(`error ${err} when try to parse json: `, data);
    }
  }
  return '';
}

export function validateInstance<T extends object>(cls: ClassConstructor<T>, plain: unknown): T {
  if (typeof plain !== 'object') throw new BadRequestException(ExceptionMessages.PLAIN_MUST_BE_OBJECT);
  const data = plainToInstance(cls, plain);
  const errors = validateSync(data, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });

  if (errors.length > 0) {
    throw new BadRequestException(ExceptionMessages.INVALID_INSTANCE_DATA.replace('{data}', JSON.stringify(plain)));
  }

  return data;
}

export function isEnumGuard<T extends object>(value: unknown, entity: T): value is T[keyof T] {
  return isEnum(value, entity);
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type LocalDate = {
  day: number;
  weekday: WeekDay;
  hour: number;
  minute: number;
};

export function getLocalTime(utcDateString: string, timeZone: string): LocalDate {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: 'numeric',
    weekday: 'long',
    day: 'numeric',
    hour12: false,
  });
  const keys = ['day', 'weekday', 'hour', 'minute'];
  const parts = formatter.formatToParts(new Date(utcDateString));
  const res: Record<string, number | WeekDay> = {};
  parts.forEach((i) => {
    if (i.type === 'weekday') {
      res[i.type] = i.value.toUpperCase() as WeekDay;
    } else if (keys.includes(i.type)) res[i.type] = Number(i.value);
  });
  for (const key of keys) {
    if (!(key in res)) {
      throw new InternalServerErrorException(ExceptionMessages.GET_LOCAL_TIME_ERROR);
    }
  }
  return res as LocalDate;
}
