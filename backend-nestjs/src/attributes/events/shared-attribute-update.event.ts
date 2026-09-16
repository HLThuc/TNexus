import { SharedAtUpdateData } from '../constants/attribute.data';

export class SharedAttributeUpdateEvent {
  constructor(public readonly data: SharedAtUpdateData) {}

  static readonly EVENT = 'shared-attribute.update';
}
