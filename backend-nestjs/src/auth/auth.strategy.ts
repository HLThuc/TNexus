import { ExceptionMessages } from '@/shared/data/common.constant';
import { UserService } from '@/users/user.service';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { JwtPayload } from './constants/auth.data';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly userService: UserService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow('JWT_ACCESS_SECRET'),
    });
  }

  /**
   * Validates and transforms the decoded JWT payload
   */
  async validate(payload: JwtPayload): Promise<JwtPayload> {
    const isDeleted = await this.userService.isDeleted(payload.id);
    if (isDeleted) throw new UnauthorizedException(ExceptionMessages.USER_HAS_BEEN_DELETED);
    return {
      email: payload.email,
      id: payload.id,
      role: payload.role,
      status: payload.status,
    };
  }
}
