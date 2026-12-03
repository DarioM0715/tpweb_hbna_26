# Backend GeoUCI

API REST del proyecto, construida con **NestJS 12 + TypeScript (ESM)**, **Prisma 7** y **PostgreSQL**. La documentación OpenAPI se sirve en `/api`.

## Estado del backend

- Modelos del schema de Prisma: `User`, `Session`, `Category`, `Map`, `Location`, `LocationRequest`, `Event`, `Comment`, `Reaction` y `Complaint`.
- CRUD REST completo para los 9 modelos: `users`, `categories`, `maps`, `locations`, `locations-request`, `events`, `comments`, `reactions` y `complaints`.
- Cada recurso expone `POST /recurso`, `GET /recurso`, `GET /recurso/:id`, `PATCH /recurso/:id` y `DELETE /recurso/:id`. Los IDs son UUID. Los listados (`GET /recurso`) son paginados; ver [Paginación](#paginación).
- Cada módulo sigue la misma estructura: controlador, servicio con `PrismaService`, esquemas Zod de creación/actualización con sus tipos inferidos, entidad y pruebas unitarias.
- La validación de las peticiones usa `StandardSchemaValidationPipe` de forma global con `@Body({ schema })` en los controladores; Swagger genera los esquemas a partir de Zod (`src/swagger.ts` documenta los `Date` como `date-time`).
- `PrismaService` está registrado como proveedor global (`src/prisma`) y usa `@prisma/adapter-pg`. Las migraciones están en `prisma/migrations`.
- Autenticación con LDAP de la UCI y sesiones JWT revocables; ver [Autenticación](#autenticación).
- Pendiente: autorización por roles y pruebas e2e de los endpoints.

## Autenticación

`POST /auth/login` valida las credenciales contra el LDAP de la UCI, guarda o actualiza el usuario (`name`, `email`, `lapel`) en la tabla `users` y abre una sesión. Responde con `{ accessToken, tokenType: "Bearer", expiresIn, user }`.

```json
{ "username": "pepe", "password": "contraseña-uci" }
```

`POST /auth/logout` necesita el header `Authorization: Bearer <accessToken>` y revoca la sesión asociada al token, por lo que deja de ser válido inmediatamente.

Las sesiones se guardan en la tabla `sessions` (id = `jti` del JWT, usuario, expiración y fecha de revocación). `JwtAuthGuard` verifica la firma, `exp`, `iss` y `aud`, comprueba que la sesión siga activa y que el usuario no esté suspendido.

Errores de `POST /auth/login`:

| Código | Cuándo ocurre | Significado |
| --- | --- | --- |
| `401 Unauthorized` | LDAP rechaza el bind con código 49 | Credenciales incorrectas. |
| `403 Forbidden` | El usuario autenticado está suspendido | No se abre sesión; incluye el motivo. |
| `503 Service Unavailable` | LDAP no responde/expira, falta configuración LDAP o no se pudo obtener el perfil | El servicio de autenticación no está disponible; las credenciales no se pudieron verificar. |

Variables de entorno (ver `.env.example`): `LDAP_URL`, `LDAP_BASE_DN`, `LDAP_DOMAIN`, `LDAP_ATTR_USERNAME`, `LDAP_ATTR_NAME`, `LDAP_ATTR_EMAIL`, `LDAP_ATTR_LAPEL`, `LDAP_EMAIL_DOMAIN`, `JWT_SECRET` (mínimo 32 caracteres), `JWT_EXPIRES_IN`, `JWT_ISSUER` y `JWT_AUDIENCE`.

## Paginación

Todos los `GET /recurso` aceptan estos parámetros de query, validados con `paginationQuerySchema` (Zod):

| Parámetro | Tipo | Valor por defecto | Descripción |
| --- | --- | --- | --- |
| `page` | entero >= 1 | `1` | Página solicitada. |
| `limit` | entero entre 1 y 100 | `20` | Elementos por página. |
| `sort` | cadena | campo por defecto del recurso | Campo de ordenación; solo se permiten campos del modelo. |
| `order` | `asc` \| `desc` | `asc` | Dirección de la ordenación. |
| `search` | cadena | — | Búsqueda por texto (se recorta). En `reactions` debe ser el UUID de una reacción, un evento o un usuario. |

## Instalación

### Requisitos

- Node.js 20 o superior y npm.
- PostgreSQL 13 o superior (los IDs por defecto usan `gen_random_uuid()`).

### Pasos

1. Instalar dependencias desde la carpeta `server`:

   ```bash
   cd eq-geouci/server
   npm install
   ```

2. Crear el archivo de entorno a partir del ejemplo:

   ```bash
   cp .env.example .env
   ```

   Y configurar `DATABASE_URL` con la cadena de conexión de tu base de datos:

   ```env
   DATABASE_URL="postgresql://usuario:password@localhost:5432/geouci?schema=public"
   ```

   Opcionalmente, añade las credenciales de Observe (`OBSERVE_APP_KEY` y `OBSERVE_APP_SECRET`). También puedes generarlas con `npx @nestjs/observe link`.

3. Generar el cliente de Prisma y aplicar las migraciones:

   ```bash
   npx prisma generate
   npx prisma migrate dev
   ```

   En producción usa `npx prisma migrate deploy` en lugar de `migrate dev`. El cliente generado se escribe en `src/generated/prisma` (ignorado por Git), así que hay que generarlo después de cada `npm install` o cuando cambie `schema.prisma`.

4. Arrancar la API:

   ```bash
   npm run start:dev
   ```

   La API queda en `http://localhost:3000` y Swagger en `http://localhost:3000/api`.

### Comandos útiles

```bash
npm run build          # compilar a dist/
npm run start          # arrancar sin watch
npm run start:prod     # arrancar la versión compilada
npm test               # pruebas unitarias (Vitest)
npm run test:e2e       # pruebas e2e (requieren la base de datos configurada)
npm run test:cov       # cobertura
npm run lint           # lint con oxlint
```
