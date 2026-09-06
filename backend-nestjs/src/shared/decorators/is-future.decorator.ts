import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

@ValidatorConstraint({ name: 'isFuture', async: false })
export class IsFutureConstraint implements ValidatorConstraintInterface {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  validate(value: unknown, args?: ValidationArguments): boolean {
    if (
      !value ||
      (typeof value !== 'string' &&
        typeof value !== 'number' &&
        !(value instanceof Date))
    ) {
      return false;
    }

    const date = new Date(value);
    return !isNaN(date.getTime()) && date.getTime() > Date.now();
  }

  defaultMessage(args: ValidationArguments): string {
    return `${args.property} must be in the future`;
  }
}

export function IsFuture(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      constraints: [],
      validator: IsFutureConstraint,
    });
  };
}
