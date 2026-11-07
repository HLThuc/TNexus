import { registerDecorator, ValidationArguments, ValidationOptions } from 'class-validator';

export function IsSafeObject(
  maxDepth = 5,
  maxKeys = 200,
  maxKB = 7,
  maxKeyLength = 64,
  validationOptions?: ValidationOptions,
) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isSafeObject',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown, _args: ValidationArguments) {
          if (value === null || value === undefined) return true;
          const maxBytes = maxKB * 1024;
          if (typeof value !== 'object') {
            if (typeof value === 'string' && Buffer.byteLength(value, 'utf8') > maxBytes) return false;
            return true;
          }

          try {
            const stringified = JSON.stringify(value);
            const byteLength = Buffer.byteLength(stringified, 'utf8');
            if (byteLength > maxBytes) return false;
          } catch {
            return false;
          }

          let totalKeys = 0;
          const seenObjects = new WeakSet<object>();

          function check(current: Record<string, unknown>, depth: number): boolean {
            if (depth > maxDepth) return false;

            if (seenObjects.has(current)) return false;
            seenObjects.add(current);

            const keys = Object.keys(current);
            totalKeys += keys.length;
            if (totalKeys > maxKeys) return false;

            for (const key of keys) {
              const val = current[key];

              if (key.length > maxKeyLength) return false;
              if (typeof val === 'object' && val !== null) {
                if (!check(val as Record<string, unknown>, depth + 1)) {
                  return false;
                }
              }
            }
            return true;
          }

          return check(value as Record<string, unknown>, 1);
        },
        defaultMessage(args: ValidationArguments) {
          return `Property '${args.property}' violates safety limits (Max: ${maxKB}KB, ${maxKeys} keys, ${maxDepth} levels, Each key has a maximum length of ${maxKeyLength} characters.).`;
        },
      },
    });
  };
}
