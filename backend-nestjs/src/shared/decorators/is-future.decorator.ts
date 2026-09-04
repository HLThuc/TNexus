import { registerDecorator, ValidationArguments, ValidationOptions, ValidatorConstraint, ValidatorConstraintInterface } from "class-validator";

@ValidatorConstraint({ name: 'isFuture', async: false })
export class IsFutureConstraint implements ValidatorConstraintInterface {
  validate(value: any, args: ValidationArguments) {
    const date = new Date(value);
    return !isNaN(date.getTime()) && date.getTime() > Date.now();
  }

  defaultMessage(args: ValidationArguments) {
    return `${args.property} must be in the future`;
  }
}

export function IsFuture(validationOptions?: ValidationOptions) {
  return function (object: Object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      constraints: [],
      validator: IsFutureConstraint,
    });
  };
}