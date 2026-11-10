import { ArgumentMetadata, BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { ExceptionMessages } from '../data/common.constant';

@Injectable()
export class NotEmptyPipe implements PipeTransform {
  transform(value: string, metadata: ArgumentMetadata) {
    if (!value || value.trim() === '') {
      throw new BadRequestException(ExceptionMessages.FIELD_CANNOT_BE_EMPTY.replace('{field}', String(metadata.data)));
    }
    return value;
  }
}
