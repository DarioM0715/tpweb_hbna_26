import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import type { AuthenticatedRequest } from './jwt-auth.guard.js';

describe('AuthController', () => {
  let controller: AuthController;

  const authService = {
    login: vi.fn(),
    logout: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: JwtService, useValue: { verifyAsync: vi.fn() } },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('delega el login al servicio', async () => {
    const dto = { username: 'pepe', password: 'secret' };
    const result = { accessToken: 'token', tokenType: 'Bearer' };
    authService.login.mockResolvedValue(result);

    await expect(controller.login(dto)).resolves.toBe(result);
    expect(authService.login).toHaveBeenCalledWith(dto);
  });

  it('cierra la sesión del token actual', async () => {
    const request = {
      user: { sessionId: 'session-1' },
    } as AuthenticatedRequest;

    await expect(controller.logout(request)).resolves.toEqual({
      message: 'Sesión cerrada',
    });
    expect(authService.logout).toHaveBeenCalledWith('session-1');
  });

  it('rechaza el logout sin sesión autenticada', async () => {
    await expect(
      controller.logout({} as AuthenticatedRequest),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(authService.logout).not.toHaveBeenCalled();
  });
});
