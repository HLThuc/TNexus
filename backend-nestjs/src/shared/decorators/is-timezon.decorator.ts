import { registerDecorator, ValidationArguments, ValidationOptions } from 'class-validator';

export function IsTimeZone(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isTimeZone',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(value: any) {
          if (typeof value !== 'string') return false;
          try {
            return Intl.supportedValuesOf('timeZone').includes(value);
          } catch {
            return false;
          }
        },
        defaultMessage: (args: ValidationArguments) => `${args.property} must be a valid IANA timezone`,
      },
    });
  };
}
