import { AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { Attribute } from '@/attributes/entities/attribute.entity';
import { MetricDataType } from '@/shared/data/common.data';
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

@Injectable()
export class AttributeWorkerService {
  private readonly logger = new Logger(AttributeWorkerService.name);
  constructor(
    @InjectRepository(Attribute)
    private readonly attributeRepository: Repository<Attribute>,
  ) {}
  async getAttribute(deviceId: string, scope: AttributeScopeEnum, key: string): Promise<MetricDataType | null> {
    try {
      const data = await this.attributeRepository.findOne({
        where: {
          deviceId,
          scope,
          key,
        },
      });
      if (data === null) return data;
      return data.value;
    } catch (err) {
      this.logger.error(`error when get attribute: ${err}`);
    }
    return null;
  }
}
