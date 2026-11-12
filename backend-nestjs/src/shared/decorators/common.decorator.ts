import { ValidatorConstraint, ValidatorConstraintInterface } from 'class-validator';

@ValidatorConstraint({ name: 'isNotUndefined', async: false })
export class IsNotUndefinedConstraint implements ValidatorConstraintInterface {
  validate(value: any) {
    return value !== undefined;
  }
  defaultMessage() {
    return 'Value cannot be undefined';
  }
}
