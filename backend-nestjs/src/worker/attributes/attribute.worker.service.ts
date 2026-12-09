import { AttributeData, AttributeScopeEnum } from '@/attributes/constants/attribute.data';
import { Attribute } from '@/attributes/entities/attribute.entity';
import { MetricDataType } from '@/shared/data/common.data';
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

@Injectable()
export class AttributeWorkerService {
  private readonly logger = new Logger(AttributeWorkerService.name);

  constructor(
    @InjectRepository(Attribute)
    private readonly attributeRepository: Repository<Attribute>,
  ) {}

  /**
   * Retrieves a single attribute value by device ID, scope and key
   * @param deviceId The identifier of the device
   * @param scope The scope of the attribute (e.g., device, user, etc.)
   * @param key The attribute key to retrieve
   * @returns The attribute value or null if not found
   */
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

  /**
   * Retrieves multiple attributes filtered by keys for a specific device and scope
   * @param deviceId The identifier of the device
   * @param scope The scope of the attributes (e.g., device, user, etc.)
   * @param keys Array of attribute keys to retrieve
   * @returns An object mapping attribute keys to their data (timestamp and value)
   */
  async getAttributeDataWithFilter(
    deviceId: string,
    scope: AttributeScopeEnum,
    keys: string[],
  ): Promise<AttributeData> {
    try {
      const data = await this.attributeRepository.find({
        where: {
          deviceId,
          scope,
          ...(keys.length && { key: In(keys) }),
        },
      });
      if (!data.length) return {};
      const result: AttributeData = {};
      return data.reduce((acc, item) => {
        acc[item.key] = {
          timestamp: (item.updatedAt || item.createdAt).getTime(),
          value: item.value,
        };
        return acc;
      }, result);
    } catch (err) {
      this.logger.error(`error when get attribute: ${err}`);
    }
    return {};
  }
}
