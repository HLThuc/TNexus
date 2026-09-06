import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';

/**
 * Type guard to safely check if the raw user object has a valid string role property
 */
function hasStringRole(user: unknown): user is { role: string } {
  return (
    typeof user === 'object' &&
    user !== null &&
    'role' in user &&
    typeof (user as Record<string, unknown>)['role'] === 'string'
  );
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    // if route not require routes then bypass
    if (!requiredRoles) {
      return true;
    }

    // Explicitly type the request to prevent implicit 'any' spread
    const request = context
      .switchToHttp()
      .getRequest<Record<string, unknown>>();

    // Safely extract the raw user object as unknown
    const user = request['user'];

    // Verify if user object exists and contains a valid string role property
    if (!hasStringRole(user)) {
      throw new ForbiddenException(
        'You do not have the authority to perform this action.',
      );
    }

    // check whether role is in list of valid roles
    const hasRole = requiredRoles.includes(user?.role);
    if (!hasRole) {
      throw new ForbiddenException(
        'You do not have the authority to perform this action.',
      );
    }

    return true;
  }
}
