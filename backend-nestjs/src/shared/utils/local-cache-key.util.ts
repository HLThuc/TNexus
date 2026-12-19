export class LocalCacheKey {
  static userDeleted(userId: string): string {
    return `usr:deleted:${userId}`;
  }
  static validateAndGetUser(userId: string, includeDel: boolean): string {
    return `usr:vld-get:${includeDel ? '1' : '0'}:${userId}`;
  }
  static cacheDeviceById(deviceId: string): string {
    return `dv:${deviceId}`;
  }
  static cacheDeviceByToken(deviceToken: string): string {
    return `dvtk:${deviceToken}`;
  }
  static validateDeviceCache(deviceId: string): string {
    return `val:dv:${deviceId}`;
  }
}
