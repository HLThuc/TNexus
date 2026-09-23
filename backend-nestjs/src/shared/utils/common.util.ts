import { Jsonb } from '../data/common.data';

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
