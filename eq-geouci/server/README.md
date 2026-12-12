# Backend GeoUCI

API REST del proyecto, construida con **NestJS 12 + TypeScript (ESM)**, **Prisma 7** y **PostgreSQL**. La documentación OpenAPI se sirve en `/api`.

## Estado del backend

- Modelos del schema de Prisma: `User`, `Session` (sesiones JWT), `Category`, `Map`, `Location`, `LocationRequest`, `Event`, `Comment`, `Reaction` y `Complaint`.
- CRUD REST completo para los 9 modelos: `users`, `categories`, `maps`, `locations`, `locations-request`, `events`, `comments`, `reactions` y `complaints`.
- Cada recurso expone `POST /recurso`, `GET /recurso`, `GET /recurso/:id`, `PATCH /recurso/:id` y `DELETE /recurso/:id`. Los IDs son UUID. Los listados (`GET /recurso`) son paginados; ver [Paginación](#paginación).
- Cada módulo sigue la misma estructura: controlador, servicio con `PrismaService`, esquemas Zod de creación/actualización con sus tipos inferidos, entidad y pruebas unitarias.
- La validación de las peticiones usa `StandardSchemaValidationPipe` de forma global con `@Body({ schema })` en los controladores; Swagger genera los esquemas a partir de Zod (`src/swagger.ts` documenta los `Date` como `date-time`).
- `PrismaService` está registrado como proveedor global (`src/prisma`) y usa `@prisma/adapter-pg`. Las migraciones están en `prisma/migrations`.
- Autenticación propia con correo y contraseña (hasheada con scrypt) y sesiones JWT revocables; autorización por roles `user` y `manager`. Ver [Autenticación y autorización](#autenticación-y-autorización).

## Autenticación y autorización

El registro y el login los gestiona la propia API; no se usa LDAP. Las contraseñas se guardan hasheadas con **scrypt** (nunca en texto plano).

| Método | Ruta | Acceso | Descripción |
| --- | --- | --- | --- |
| `POST` | `/auth/register` | Público | Crea una cuenta con `{ name, email, lapel, password }` y devuelve un token. El rol inicial siempre es `user`. |
| `POST` | `/auth/login` | Público | Autentica con `{ email, password }` y devuelve `{ accessToken, tokenType, expiresIn, user }`. |
| `GET` | `/auth/me` | Autenticado | Devuelve el perfil del usuario del token. |
| `POST` | `/auth/logout` | Autenticado | Revoca la sesión del token usado. |

Cada login crea una sesión en la tabla `sessions`; el JWT incluye `sub` y `jti` y el guard global comprueba que la sesión siga vigente. Envía el token como `Authorization: Bearer <token>`.

Los roles son los del enum `Role` de Prisma: `user` y `manager`. Todos los endpoints requieren token salvo los marcados como públicos:

| Recurso | Público | `user` y `manager` | Solo `manager` |
| --- | --- | --- | --- |
| `categories`, `maps`, `locations` | `GET` | — | `POST`, `PATCH`, `DELETE` |
| `events`, `comments`, `reactions` | `GET` | `POST`, `PATCH`, `DELETE` | — |
| `complaints` | — | `POST`, `PATCH`, `DELETE` | `GET` |
| `locations-request` | — | `POST`, `GET`, `PATCH`, `DELETE` | — |
| `users` | — | — | Todo el CRUD |

Un `manager` puede crear usuarios (incluido otro `manager`) con `POST /users` y asignarles contraseña y rol.

Los recursos asociados a un usuario (`events`, `comments`, `reactions`, `complaints` y `locations-request`) toman automáticamente el id del usuario autenticado al crearse: no envíes `organizerId`, `userId` ni `applicantId` en el body. Después de crearlos, solo su creador o un `manager` pueden editarlos o eliminarlos; cualquier otro usuario autenticado recibe `403`.

Un `manager` puede reasignar `organizerId` al actualizar un evento. En `locations-request`, un `user` siempre crea la solicitud en estado `pending` y solo puede editar su contenido o cancelarla; aceptarla, asignarle un gestor o vincular una ubicación queda reservado a un `manager`.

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

   Para la autenticación configura `JWT_SECRET` (obligatorio y de al menos 32 caracteres). Opcionalmente puedes ajustar `JWT_EXPIRES_IN` (por defecto `8h`), `JWT_ISSUER` y `JWT_AUDIENCE`:

   ```env
   JWT_SECRET="un-secreto-de-al-menos-32-caracteres"
   JWT_EXPIRES_IN="8h"
   JWT_ISSUER="geouci"
   JWT_AUDIENCE="geouci-web"
   ```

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
npm run lint           # lint con oxlint
npm run create:manager # crea o promueve un administrador (rol manager)
```

Las pruebas se detallan en [Pruebas](#pruebas).

#### Crear un administrador

El registro público (`POST /auth/register`) siempre crea usuarios con rol `user`. Para crear el primer gestor usa:

```bash
npm run create:manager
```

El comando pide el correo y la contraseña de forma interactiva. También puedes pasar los datos como argumentos:

```bash
npm run create:manager -- --email admin@uci.cu --password "secreto-123" --name "Admin UCI" --lapel "ADMIN-01"
```

Si el correo ya existe, el usuario se promueve a `manager` y se actualiza su contraseña. Requiere `DATABASE_URL` configurada y compila el proyecto antes de crear el usuario.

## Pruebas

| Ámbito | Comando | Qué ejecuta | Requisitos |
| --- | --- | --- | --- |
| Backend (`eq-geouci/server`) | `npm test` | Suite unitaria y de integración (Vitest, archivos `*.spec.ts`) | Ninguno |
| Backend (`eq-geouci/server`) | `npm run test:watch` | La misma suite en modo watch | Ninguno |
| Backend (`eq-geouci/server`) | `npm run test:cov` | Suite con reporte de cobertura | Ninguno |
| Backend (`eq-geouci/server`) | `npm run test:e2e` | Pruebas end-to-end (`*.e2e-spec.ts`) | `DATABASE_URL` y migraciones aplicadas |
| Backend (`eq-geouci/server`) | `npm run test:debug` | Suite en modo depuración (`--inspect-brk`) | Ninguno |
| Backend (`eq-geouci/server`) | `npm test -- src/events/events.service.spec.ts` | Un único archivo de pruebas | Ninguno |
| Backend (`eq-geouci/server`) | `npm run lint` | Lint con oxlint (type-aware) | Ninguno |
| Backend (`eq-geouci/server`) | `npm run build` | Compilación de Nest/TypeScript | Ninguno |
| Frontend (`eq-geouci`) | `npm test` | Pruebas de validación del cliente (`node --test tests/*.test.mjs`) | Ninguno |
| Frontend (`eq-geouci`) | `node --test tests/validation.test.mjs` | Un único archivo de pruebas | Ninguno |
| Frontend (`eq-geouci`) | `npm run build` | Type-check y build de Vite | Ninguno |

Para ejecutar todo desde la raíz del repositorio:

```bash
# Backend
cd eq-geouci/server
npm test
npm run test:e2e
npm run lint
npm run build
```

```bash
# Frontend (en otra terminal, desde la raíz del repositorio)
cd eq-geouci
npm test
npm run build
```

> `npm run test:e2e` necesita una instancia de PostgreSQL accesible mediante `DATABASE_URL` y con las migraciones aplicadas. El resto de pruebas no requiere base de datos.
