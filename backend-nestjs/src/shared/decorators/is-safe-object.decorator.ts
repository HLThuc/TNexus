import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
} from 'class-validator';

export function IsSafeObject(
  maxDepth = 5,
  maxKeys = 200,
  validationOptions?: ValidationOptions,
) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isSafeObject',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        validate(value: unknown, args: ValidationArguments) {
          if (value === null || value === undefined) return true;
          if (typeof value !== 'object') return true;

          let totalKeys = 0;
          const seenObjects = new WeakSet<object>();

          function check(
            current: Record<string, unknown>,
            depth: number,
          ): boolean {
            if (depth > maxDepth) return false;

            if (seenObjects.has(current)) return false;
            seenObjects.add(current);

            const keys = Object.keys(current);
            totalKeys += keys.length;
            if (totalKeys > maxKeys) return false;

            for (const key of keys) {
              const val = current[key];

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
          return `${args.property} too complex, or containing excessive loops or nesting ${maxDepth} level.`;
        },
      },
    });
  };
}
