import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { RoleName } from '@goodskart/shared-types';
import { config } from '../config/config';

/** Access-token claims. `sid` is the refresh-token family (one per login). */
export interface AuthUser {
  sub: string;
  roles: RoleName[];
  sid: string;
}

const PUBLIC_KEY = 'isPublic';
const ROLES_KEY = 'roles';

/** Route needs no token (auth endpoints, health). */
export const Public = () => SetMetadata(PUBLIC_KEY, true);
/** Route needs at least one of these roles (role-based access control). */
export const Roles = (...roles: RoleName[]) => SetMetadata(ROLES_KEY, roles);

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user,
);

/** Global guard: every route needs a valid access token unless marked @Public(); then @Roles() is enforced. */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  canActivate(ctx: ExecutionContext): boolean {
    // Socket.IO gateways check the token themselves (on connect and on every message).
    if (ctx.getType() !== 'http') return true;
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, targets)) return true;

    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new UnauthorizedException('Please sign in');
    try {
      req.user = this.jwt.verify<AuthUser>(header.slice(7), { secret: config.jwt.accessSecret });
    } catch {
      throw new UnauthorizedException({ message: 'Your session has expired. Please sign in again.', code: 'TOKEN_EXPIRED' });
    }

    const roles = this.reflector.getAllAndOverride<RoleName[] | undefined>(ROLES_KEY, targets);
    if (roles?.length && !roles.some((r) => (req.user as AuthUser).roles.includes(r))) {
      throw new ForbiddenException({ message: 'You do not have access to this resource', code: 'FORBIDDEN_ROLE' });
    }
    return true;
  }
}
