export class RateLimitKeyUtil {
  static byDevice(deviceId: string, extraKey: string): string {
    return `dv:${deviceId}:${extraKey}`;
  }

  static byIp(ip: string, extraKey: string): string {
    return `ip:${ip}:${extraKey}`;
  }

  static byUser(userId: string, extraKey: string): string {
    return `usr:${userId}:${extraKey}`;
  }
}
