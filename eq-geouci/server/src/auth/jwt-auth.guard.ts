import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { AuthService, type AuthenticatedUser } from './auth.service.js';

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser & { sessionId: string };
}

interface SessionClaims {
  sub?: string;
  jti?: string;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const [scheme, token] = request.headers.authorization?.split(' ') ?? [];

    if (scheme?.toLowerCase() !== 'bearer' || !token) {
      throw new UnauthorizedException('Se requiere un token Bearer');
    }

    let claims: SessionClaims;
    try {
      claims = await this.jwtService.verifyAsync<SessionClaims>(token);
    } catch {
      throw new UnauthorizedException('Token inválido o expirado');
    }

    if (!claims.sub || !claims.jti) {
      throw new UnauthorizedException('Token inválido');
    }

    const user = await this.authService.getSessionUser(claims.jti, claims.sub);

    if (!user) {
      throw new UnauthorizedException('Sesión no válida');
    }

    request.user = { ...user, sessionId: claims.jti };
    return true;
  }
}
