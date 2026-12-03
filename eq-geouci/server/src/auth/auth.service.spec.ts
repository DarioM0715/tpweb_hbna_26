import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';

describe('AuthService', () => {
  let service: AuthService;

  const config = {
    get: vi.fn(
      (key: string) =>
        ({
          LDAP_URL: 'ldaps://ldap.example.com:636',
          LDAP_BASE_DN: 'dc=uci,dc=cu',
          LDAP_DOMAIN: 'UCI',
        })[key],
    ),
  };
  const prisma = {
    user: { upsert: vi.fn() },
    session: {
      create: vi.fn(),
      updateMany: vi.fn(),
      findUnique: vi.fn(),
    },
  };
  const jwt = {
    sign: vi.fn(() => 'signed-token'),
    decode: vi.fn(() => ({ exp: Math.floor(Date.now() / 1000) + 3600 })),
  };

  const profile = {
    username: 'pepe',
    name: 'Pepe Pérez',
    email: 'pepe@uci.cu',
    lapel: 'UCI-24001',
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: ConfigService, useValue: config },
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwt },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('guarda el usuario de LDAP y devuelve un token de sesión', async () => {
    vi.spyOn(service, 'validateUser').mockResolvedValue(profile);
    prisma.user.upsert.mockResolvedValue({
      id: 'user-1',
      name: profile.name,
      email: profile.email,
      lapel: profile.lapel,
      role: Role.user,
      is_resident: false,
      suspended: false,
      reason_suspension: null,
    });

    const result = await service.login({
      username: profile.username,
      password: 'secret',
    });

    expect(prisma.user.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { email: profile.email },
        create: {
          name: profile.name,
          email: profile.email,
          lapel: profile.lapel,
        },
      }),
    );
    expect(jwt.sign).toHaveBeenCalledWith(
      expect.objectContaining({ sub: 'user-1' }),
    );
    expect(prisma.session.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ userId: 'user-1' }),
      }),
    );
    expect(result.accessToken).toBe('signed-token');
    expect(result.tokenType).toBe('Bearer');
    expect(result.user.email).toBe(profile.email);
  });

  it('rechaza credenciales inválidas sin escribir en la base de datos', async () => {
    vi.spyOn(service, 'validateUser').mockResolvedValue(null);

    await expect(
      service.login({ username: 'pepe', password: 'wrong' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.user.upsert).not.toHaveBeenCalled();
    expect(prisma.session.create).not.toHaveBeenCalled();
  });

  it('no abre sesión para un usuario suspendido', async () => {
    vi.spyOn(service, 'validateUser').mockResolvedValue(profile);
    prisma.user.upsert.mockResolvedValue({
      id: 'user-1',
      name: profile.name,
      email: profile.email,
      lapel: profile.lapel,
      role: Role.user,
      is_resident: false,
      suspended: true,
      reason_suspension: 'Spam',
    });

    await expect(
      service.login({ username: 'pepe', password: 'secret' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.session.create).not.toHaveBeenCalled();
  });

  it('revoca la sesión al cerrar sesión', async () => {
    await service.logout('session-1');

    expect(prisma.session.updateMany).toHaveBeenCalledWith({
      where: { id: 'session-1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it('devuelve el usuario solo si la sesión está vigente', async () => {
    const user = {
      id: 'user-1',
      name: profile.name,
      email: profile.email,
      lapel: profile.lapel,
      role: Role.user,
      is_resident: false,
      suspended: false,
      reason_suspension: null,
    };
    prisma.session.findUnique.mockResolvedValue({
      userId: 'user-1',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user,
    });

    await expect(
      service.getSessionUser('session-1', 'user-1'),
    ).resolves.toEqual({
      id: user.id,
      name: user.name,
      email: user.email,
      lapel: user.lapel,
      role: user.role,
      is_resident: user.is_resident,
    });
  });

  it('rechaza sesiones revocadas, expiradas o de otro usuario', async () => {
    const baseUser = {
      id: 'user-1',
      name: profile.name,
      email: profile.email,
      lapel: profile.lapel,
      role: Role.user,
      is_resident: false,
      suspended: false,
      reason_suspension: null,
    };

    prisma.session.findUnique.mockResolvedValueOnce({
      userId: 'user-1',
      revokedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
      user: baseUser,
    });
    prisma.session.findUnique.mockResolvedValueOnce({
      userId: 'user-1',
      revokedAt: null,
      expiresAt: new Date(Date.now() - 60_000),
      user: baseUser,
    });
    prisma.session.findUnique.mockResolvedValueOnce({
      userId: 'user-2',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: baseUser,
    });
    prisma.session.findUnique.mockResolvedValueOnce(null);

    await expect(service.getSessionUser('s1', 'user-1')).resolves.toBeNull();
    await expect(service.getSessionUser('s2', 'user-1')).resolves.toBeNull();
    await expect(service.getSessionUser('s3', 'user-1')).resolves.toBeNull();
    await expect(service.getSessionUser('s4', 'user-1')).resolves.toBeNull();
  });
});
