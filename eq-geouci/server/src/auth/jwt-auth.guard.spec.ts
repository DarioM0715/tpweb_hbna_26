import { UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service.js';
import { JwtAuthGuard, type AuthenticatedRequest } from './jwt-auth.guard.js';

describe('JwtAuthGuard', () => {
  const jwtService = { verifyAsync: vi.fn() };
  const authService = { getSessionUser: vi.fn() };
  let guard: JwtAuthGuard;
  let request: AuthenticatedRequest;

  const context = () =>
    ({
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    }) as ExecutionContext;

  beforeEach(() => {
    vi.clearAllMocks();
    guard = new JwtAuthGuard(
      jwtService as unknown as JwtService,
      authService as unknown as AuthService,
    );
    request = { headers: {} } as AuthenticatedRequest;
  });

  it('permite el acceso y expone el usuario de una sesión válida', async () => {
    const user = {
      id: 'user-1',
      name: 'Pepe Pérez',
      email: 'pepe@uci.cu',
      lapel: 'UCI-24001',
      role: 'user' as const,
      is_resident: false,
    };
    jwtService.verifyAsync.mockResolvedValue({
      sub: user.id,
      jti: 'session-1',
    });
    authService.getSessionUser.mockResolvedValue(user);
    request.headers.authorization = 'Bearer token-valido';

    await expect(guard.canActivate(context())).resolves.toBe(true);
    expect(authService.getSessionUser).toHaveBeenCalledWith(
      'session-1',
      user.id,
    );
    expect(request.user).toEqual({ ...user, sessionId: 'session-1' });
  });

  it('rechaza peticiones sin token Bearer', async () => {
    await expect(guard.canActivate(context())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    request.headers.authorization = 'Basic abc';
    await expect(guard.canActivate(context())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
  });

  it('rechaza tokens inválidos', async () => {
    jwtService.verifyAsync.mockRejectedValue(new Error('jwt expired'));
    request.headers.authorization = 'Bearer token-invalido';

    await expect(guard.canActivate(context())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(authService.getSessionUser).not.toHaveBeenCalled();
  });

  it('rechaza tokens cuya sesión ya no existe', async () => {
    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      jti: 'session-1',
    });
    authService.getSessionUser.mockResolvedValue(null);
    request.headers.authorization = 'Bearer token-revocado';

    await expect(guard.canActivate(context())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
