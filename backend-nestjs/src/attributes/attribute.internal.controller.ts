import { Body, Controller, Param, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { AttributeService } from './attribute.service';
import { GetSetAttDto, SaveAttributeDto } from './dto/attribute.dto';

@Controller(`internal/attributes`)
@ApiExcludeController()
export class AttributeInternalController {
  constructor(private readonly attributeService: AttributeService) {}

  @Post(':scope/devices/:deviceId')
  async pushAttribute(@Body() body: SaveAttributeDto, @Param() param: GetSetAttDto): Promise<{ success: boolean }> {
    const { deviceId, scope } = param;
    await this.attributeService.saveAttribute(deviceId, scope, body);
    return { success: true };
  }
}
