import { InternalServerErrorException } from '@nestjs/common';
import { ExceptionMessages } from '../data/common.constant';
import { CompareOperatorEnum } from '../data/common.enum';

/**
 * @description compare between leftVal and rightVal
 * @param leftVal
 * @param rightVal
 * @param operator
 * @returns lefVal [compare] rightVal
 */
export function compareTelemetryData(leftVal: any, rightVal: any, operator: CompareOperatorEnum): boolean {
  if (operator === CompareOperatorEnum.EQ) return leftVal === rightVal;
  if (operator === CompareOperatorEnum.GT) return leftVal > rightVal;
  if (operator === CompareOperatorEnum.GTE) return leftVal >= rightVal;
  if (operator === CompareOperatorEnum.LT) return leftVal < rightVal;
  if (operator === CompareOperatorEnum.LTE) return leftVal <= rightVal;
  if (operator === CompareOperatorEnum.NE) return leftVal === rightVal;
  throw new InternalServerErrorException(
    ExceptionMessages.INVALID_OPERATOR_TYPE.replace('{operator}', String(operator)),
  );
}
