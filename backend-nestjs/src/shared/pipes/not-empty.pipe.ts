import { ArgumentMetadata, BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

@Injectable()
export class NotEmptyPipe implements PipeTransform {
  transform(value: string, metadata: ArgumentMetadata) {
    if (!value || value.trim() === '') {
      throw new BadRequestException(`${metadata.data} can not empty`);
    }
    return value;
  }
}
