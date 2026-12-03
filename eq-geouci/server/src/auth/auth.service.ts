import { randomUUID } from 'node:crypto';
import {
  ForbiddenException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { JwtPayload } from 'jsonwebtoken';
import ldapJs from 'ldapjs';
import type * as ldap from 'ldapjs';
import type { Role } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { LoginDto } from './dto/auth.dto.js';

const DEFAULT_JWT_TTL_SECONDS = 8 * 60 * 60;

const userSelect = {
  id: true,
  name: true,
  email: true,
  lapel: true,
  role: true,
  is_resident: true,
  suspended: true,
  reason_suspension: true,
} as const;

interface LdapProfile {
  username: string;
  name: string;
  email: string;
  lapel: string;
}

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  lapel: string;
  role: Role;
  is_resident: boolean;
}

export interface LoginResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: AuthenticatedUser;
}

interface SessionPayload extends JwtPayload {
  sub: string;
  jti: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

 
  async validateUser(
    username: string,
    password: string,
  ): Promise<LdapProfile | null> {
    const ldapUrl = this.configService.get<string>('LDAP_URL');
    const baseDn = this.configService.get<string>('LDAP_BASE_DN');
    const domain = this.configService.get<string>('LDAP_DOMAIN');

    if (!ldapUrl || !baseDn) {
      this.logger.error(
        'LDAP_URL y LDAP_BASE_DN son obligatorios para autenticar',
      );
      throw new ServiceUnavailableException(
        'El servicio de autenticación (LDAP) no está configurado',
      );
    }

    const usernameAttribute =
      this.configService.get<string>('LDAP_ATTR_USERNAME') ?? 'sAMAccountName';
    const nameAttribute =
      this.configService.get<string>('LDAP_ATTR_NAME') ?? 'displayName';
    const emailAttribute =
      this.configService.get<string>('LDAP_ATTR_EMAIL') ?? 'mail';
    const lapelAttribute =
      this.configService.get<string>('LDAP_ATTR_LAPEL') ?? 'employeeNumber';
    const emailDomain =
      this.configService.get<string>('LDAP_EMAIL_DOMAIN') ?? 'uci.cu';

    const principal = domain ? `${domain}\\${username}` : username;
    const client = ldapJs.createClient({
      url: ldapUrl,
      connectTimeout: 5000,
      timeout: 10000,
    });

    client.on('error', (err: ldap.Error) => {
      this.logger.error(`Error de conexión LDAP: ${err.message}`);
    });

    try {
      try {
        await new Promise<void>((resolve, reject) => {
          client.bind(principal, password, (err) =>
            err ? reject(err) : resolve(),
          );
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);

        // Solo el rechazo del bind por credenciales es un 401; cualquier
        // otro error (timeout, DNS, TLS, etc.) significa que LDAP no está
        // disponible y las credenciales nunca llegaron a evaluarse.
        if (isInvalidCredentialsError(err)) {
          this.logger.warn(
            `Credenciales inválidas para ${username}: ${message}`,
          );
          return null;
        }

        this.logger.error(`Error de conexión LDAP: ${message}`);
        throw new ServiceUnavailableException(
          'No se pudo conectar con el servicio de autenticación (LDAP)',
        );
      }

      this.logger.log(`Autenticación LDAP exitosa para ${username}`);

      let entry: ldap.SearchEntry | null;
      try {
        entry = await this.searchLdapUser(
          client,
          baseDn,
          usernameAttribute,
          username,
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        this.logger.error(
          `Error al buscar el perfil LDAP de ${username}: ${message}`,
        );
        throw new ServiceUnavailableException(
          'No se pudo obtener el perfil del usuario desde LDAP',
        );
      }

      if (!entry) {
        this.logger.warn(`No se encontraron datos LDAP para ${username}`);
        throw new ServiceUnavailableException(
          'No se pudo obtener el perfil del usuario desde LDAP',
        );
      }

      return this.toProfile(entry, {
        username,
        nameAttribute,
        emailAttribute,
        lapelAttribute,
        emailDomain,
      });
    } finally {
      // No esperamos al callback: si la conexión ya cayó, ldapjs puede no
      // llegar a invocarlo y la petición quedaría colgada.
      client.unbind();
    }
  }

  async login({ username, password }: LoginDto): Promise<LoginResponse> {
    const profile = await this.validateUser(username, password);

    if (!profile) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const user = await this.prisma.user.upsert({
      where: { email: profile.email },
      update: {
        name: profile.name,
        lapel: profile.lapel,
      },
      create: {
        name: profile.name,
        email: profile.email,
        lapel: profile.lapel,
      },
      select: userSelect,
    });

    if (user.suspended) {
      const reason = user.reason_suspension
        ? `: ${user.reason_suspension}`
        : '';
      throw new ForbiddenException(`Usuario suspendido${reason}`);
    }

    const sessionId = randomUUID();
    const payload: SessionPayload = {
      sub: user.id,
      jti: sessionId,
      email: user.email,
      lapel: user.lapel,
      role: user.role,
    };
    const accessToken = this.jwtService.sign(payload);

    const now = Math.floor(Date.now() / 1000);
    const expiresAtSeconds =
      this.jwtService.decode<JwtPayload>(accessToken)?.exp ??
      now + DEFAULT_JWT_TTL_SECONDS;

    await this.prisma.session.create({
      data: {
        id: sessionId,
        userId: user.id,
        expiresAt: new Date(expiresAtSeconds * 1000),
      },
    });

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn: Math.max(0, expiresAtSeconds - now),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        lapel: user.lapel,
        role: user.role,
        is_resident: user.is_resident,
      },
    };
  }

  /** Cierra la sesión asociada al token usado en la petición. */
  async logout(sessionId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Devuelve el usuario de una sesión vigente, o `null` si no lo está. */
  async getSessionUser(
    sessionId: string,
    userId: string,
  ): Promise<AuthenticatedUser | null> {
    const session = await this.prisma.session.findUnique({
      where: { id: sessionId },
      select: {
        userId: true,
        revokedAt: true,
        expiresAt: true,
        user: { select: userSelect },
      },
    });

    if (
      !session ||
      session.userId !== userId ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      session.user.suspended
    ) {
      return null;
    }

    const { id, name, email, lapel, role, is_resident } = session.user;
    return { id, name, email, lapel, role, is_resident };
  }

  private searchLdapUser(
    client: ldap.Client,
    baseDn: string,
    usernameAttribute: string,
    username: string,
  ): Promise<ldap.SearchEntry | null> {
    return new Promise((resolve, reject) => {
      client.search(
        baseDn,
        {
          scope: 'sub',
          filter: `(${usernameAttribute}=${escapeLdapFilterValue(username)})`,
          attributes: [
            usernameAttribute,
            'displayName',
            'cn',
            'mail',
            'userPrincipalName',
            'employeeNumber',
          ],
        },
        (err, result) => {
          if (err) {
            reject(err);
            return;
          }

          let found: ldap.SearchEntry | undefined;
          result.on('searchEntry', (entry) => {
            found ??= entry;
          });
          result.on('error', (searchError) => reject(searchError));
          result.on('end', (done) => {
            if (done && done.status !== 0) {
              reject(
                new Error(
                  done.errorMessage || `Búsqueda LDAP fallida (${done.status})`,
                ),
              );
              return;
            }
            resolve(found ?? null);
          });
        },
      );
    });
  }

  private toProfile(
    entry: ldap.SearchEntry,
    options: {
      username: string;
      nameAttribute: string;
      emailAttribute: string;
      lapelAttribute: string;
      emailDomain: string;
    },
  ): LdapProfile {
    const value = (attribute: string): string | undefined => {
      const found = entry.attributes.find(
        (attr) => attr.type.toLowerCase() === attribute.toLowerCase(),
      );
      if (!found) return undefined;

      const raw = Array.isArray(found.values) ? found.values[0] : found.values;
      const text = typeof raw === 'string' ? raw.trim() : '';
      return text.length > 0 ? text : undefined;
    };

    return {
      username: options.username,
      name:
        value(options.nameAttribute) ??
        value('displayName') ??
        value('cn') ??
        options.username,
      email:
        value(options.emailAttribute) ??
        value('mail') ??
        value('userPrincipalName') ??
        `${options.username}@${options.emailDomain}`,
      lapel:
        value(options.lapelAttribute) ??
        value('employeeNumber') ??
        options.username,
    };
  }
}

/** ldapjs identifica el rechazo de credenciales con el código LDAP 49. */
function isInvalidCredentialsError(err: unknown): boolean {
  if (err === null || typeof err !== 'object') return false;

  const { code, name, message } = err as {
    code?: unknown;
    name?: unknown;
    message?: unknown;
  };

  if (code === 49 || code === '49' || code === 'LDAP_INVALID_CREDENTIALS') {
    return true;
  }

  const asText = (value: unknown): string =>
    typeof value === 'string' ? value : '';
  const text = `${asText(name)} ${asText(message)}`;
  return /invalid\s*credentials|invalidcredentials/i.test(text);
}

/** Escapa los caracteres especiales de un filtro LDAP (RFC 4515). */
function escapeLdapFilterValue(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\\*()\u0000]/g, (char) => {
    const hex = char.charCodeAt(0).toString(16).padStart(2, '0');
    return `\\${hex}`;
  });
}
