import { registerDecorator, ValidationArguments, ValidationOptions } from 'class-validator';

export function IsTimeZone(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isTimeZone',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown) {
          if (typeof value !== 'string') return false;
          try {
            // Throws RangeError if timezone is invalid
            Intl.DateTimeFormat(undefined, { timeZone: value });
            return true;
          } catch {
            return false;
          }
        },
        defaultMessage: (args: ValidationArguments) => `${args.property} must be a valid IANA timezone`,
      },
    });
  };
}
