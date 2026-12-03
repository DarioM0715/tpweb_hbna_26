import { EventEmitter } from 'node:events';
import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));

vi.mock('ldapjs', () => ({
  default: { createClient },
}));

describe('AuthService (LDAP)', () => {
  let service: AuthService;

  const configValues: Record<string, string> = {
    LDAP_URL: 'ldaps://ldap.example.com:636',
    LDAP_BASE_DN: 'dc=uci,dc=cu',
    LDAP_DOMAIN: 'UCI',
  };
  const config = { get: vi.fn((key: string) => configValues[key]) };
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

  const ldapEntry = {
    attributes: [
      { type: 'displayName', values: ['Pepe Pérez'] },
      { type: 'mail', values: ['pepe@uci.cu'] },
      { type: 'employeeNumber', values: ['UCI-24001'] },
    ],
  };

  type ClientOptions = {
    bindError?: unknown;
    searchError?: unknown;
    searchResult?: typeof ldapEntry | null;
  };

  function setupClient({
    bindError,
    searchError,
    searchResult = ldapEntry,
  }: ClientOptions = {}) {
    const bind = vi.fn(
      (
        _principal: string,
        _password: string,
        callback: (err?: unknown) => void,
      ) => callback(bindError),
    );
    const search = vi.fn(
      (
        _baseDn: string,
        _options: unknown,
        callback: (err?: unknown, result?: EventEmitter) => void,
      ) => {
        const result = new EventEmitter();
        callback(undefined, result);

        // Los listeners se registran dentro del callback, así que emitimos
        // después de que la pila actual termine.
        queueMicrotask(() => {
          if (searchError) {
            result.emit('error', searchError);
            return;
          }
          if (searchResult) result.emit('searchEntry', searchResult);
          result.emit('end', { status: 0 });
        });
      },
    );
    const unbind = vi.fn();

    createClient.mockReturnValue({ on: vi.fn(), bind, search, unbind });
    return { bind, search, unbind };
  }

  async function expectServiceUnavailable(
    promise: Promise<unknown>,
    message: string,
  ) {
    const error = await promise.catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect((error as ServiceUnavailableException).getStatus()).toBe(503);
    expect((error as Error).message).toBe(message);
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    setupClient();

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

  it('devuelve null solo cuando LDAP rechaza las credenciales', async () => {
    setupClient({
      bindError: {
        code: 49,
        name: 'InvalidCredentialsError',
        message: 'Invalid Credentials',
      },
    });

    await expect(service.validateUser('pepe', 'wrong')).resolves.toBeNull();
    await expect(
      service.login({ username: 'pepe', password: 'wrong' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.user.upsert).not.toHaveBeenCalled();
  });

  it('devuelve 503 cuando LDAP no responde al bind', async () => {
    setupClient({
      bindError: new Error('connectTimeout: connection timeout'),
    });

    await expectServiceUnavailable(
      service.validateUser('pepe', 'secret'),
      'No se pudo conectar con el servicio de autenticación (LDAP)',
    );
  });

  it('propaga el 503 al login sin escribir en la base de datos', async () => {
    setupClient({ bindError: new Error('socket hang up') });

    await expectServiceUnavailable(
      service.login({ username: 'pepe', password: 'secret' }),
      'No se pudo conectar con el servicio de autenticación (LDAP)',
    );
    expect(prisma.user.upsert).not.toHaveBeenCalled();
    expect(prisma.session.create).not.toHaveBeenCalled();
  });

  it('devuelve 503 cuando LDAP autentica pero no devuelve perfil', async () => {
    setupClient({ searchResult: null });

    await expectServiceUnavailable(
      service.validateUser('pepe', 'secret'),
      'No se pudo obtener el perfil del usuario desde LDAP',
    );
  });

  it('devuelve 503 cuando falla la búsqueda del perfil', async () => {
    setupClient({ searchError: new Error('search failed') });

    await expectServiceUnavailable(
      service.validateUser('pepe', 'secret'),
      'No se pudo obtener el perfil del usuario desde LDAP',
    );
  });

  it('devuelve 503 si falta la configuración LDAP', async () => {
    const ldapUrl = configValues.LDAP_URL;
    delete configValues.LDAP_URL;

    try {
      await expectServiceUnavailable(
        service.validateUser('pepe', 'secret'),
        'El servicio de autenticación (LDAP) no está configurado',
      );
    } finally {
      configValues.LDAP_URL = ldapUrl;
    }
  });

  it('devuelve el perfil cuando el bind y la búsqueda son correctos', async () => {
    await expect(service.validateUser('pepe', 'secret')).resolves.toEqual({
      username: 'pepe',
      name: 'Pepe Pérez',
      email: 'pepe@uci.cu',
      lapel: 'UCI-24001',
    });
  });

  it('cierra el cliente LDAP incluso cuando falla la conexión', async () => {
    const { unbind } = setupClient({
      bindError: Object.assign(new Error('Invalid Credentials'), { code: 49 }),
    });

    await service.validateUser('pepe', 'wrong');

    expect(unbind).toHaveBeenCalledOnce();
  });
});
