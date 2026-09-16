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
