import { JwtService } from '@nestjs/jwt';

export function parseToken<T>(token: string): T | null {
  const jwt = new JwtService();
  const rawToken = token.startsWith('Bearer ') ? token.slice(7) : token;
  const decoded = jwt.decode<T>(rawToken);
  return decoded;
}
