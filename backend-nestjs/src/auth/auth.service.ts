// src/auth/auth.service.ts
import { HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserService } from 'src/users/user.service';
import * as bcrypt from 'bcrypt';
import { LoginResponse } from './auth.dto';

@Injectable()
export class AuthService {
  constructor(
    private usersService: UserService,
    private jwtService: JwtService,
  ) {}

  async validateUser(email: string, pass: string): Promise<any> {
    const user = await this.usersService.findByEmail(email);
    
    if (user && bcrypt.compareSync(pass, user.passwordHash)) {
      const { passwordHash, ...result } = user;
      return result;
    }
    return null;
  }

  async login(email: string, password: string): Promise<LoginResponse> {
    const user = await this.usersService.findByEmail(email);
    if (!user) {
      throw new HttpException(
        "wrong email or password",
        HttpStatus.UNAUTHORIZED
      );
    }
    if (bcrypt.compareSync(password, user.passwordHash)) {
      const payload = { email: user.email, sub: user.id, role: user.role };
      const jwt = this.jwtService.sign(payload);
      const { passwordHash, ...userData } = user;
      return {
        access_token: jwt,
        user: { ...userData },
      };
    }
    throw new HttpException(
      "wrong email or password",
      HttpStatus.UNAUTHORIZED
    );
  }
}
