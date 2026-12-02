# Despliegue del MVP · Vercel + Render + Supabase

> **Estado: PREPARADO, NO EJECUTADO.** Nada de esto se ha aplicado. Crear servicios, cargar secretos, aplicar migraciones de
> producción y publicar requieren la autorización expresa del responsable. La elección de proveedores (Vercel, Render,
> Supabase) es la indicada por el responsable el 2026-11-29 y debe registrarse en un ADR de despliegue (pendiente: los ADR no
> se modifican desde este trabajo).

## 1. Piezas

| Pieza | Proveedor | Origen en el repositorio | Configuración |
|---|---|---|---|
| Frontend Next.js 16 | Vercel | `frontend/` (Root Directory) | Detección automática de Next.js; `npm run build` |
| API NestJS (monolito) | Render (Web Service) | `backend/` | [`render.yaml`](../../render.yaml): `npm ci && npm run build`, `npm run start:prod`, health check `GET /api/v1/salud` |
| PostgreSQL, Auth, Storage | Supabase | `backend/prisma/migrations/` | Proyecto de producción |

## 2. Variables

### Vercel (frontend) · todas públicas por diseño

| Variable | Valor |
|---|---|
| `NEXT_PUBLIC_API_URL` | `https://<servicio>.onrender.com` (o el dominio propio de la API) |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clave **publicable** (`sb_publishable_…`). **Nunca** la clave de servicio |

El frontend solo lee estas tres variables (verificado: ninguna referencia al emisor local de pruebas fuera de `e2e-real/`).

### Render (API) · secretos en el panel, nunca en el repositorio

| Variable | Valor | Notas |
|---|---|---|
| `NODE_ENV` | `production` | Activa la guarda de arranque |
| `DATABASE_URL` | Pooler de transacciones de Supabase (6543) | |
| `DIRECT_URL` | Conexión de sesión (5432) | Solo migraciones (ver `prisma.config.ts`) |
| `SUPABASE_URL` | `https://<ref>.supabase.co` | Debe ser https |
| `SUPABASE_ANON_KEY` | Clave publicable | Registro de clientes |
| `SUPABASE_SERVICE_ROLE_KEY` | Clave **secreta** | Invitaciones y Storage |
| `SUPABASE_STORAGE_BUCKET` | `productos` | |
| `FRONTEND_URL` | `https://<proyecto>.vercel.app` (o dominio propio) | Único origen CORS |
| `SUPABASE_JWT_SECRET` | **No definir** | Producción verifica con JWKS (ES256) |

**Guarda de arranque** (`backend/src/shared/config/validar-produccion.ts`): con `NODE_ENV=production` la API **no arranca**
si `SUPABASE_URL` no es https o es local (el emisor de tokens de las pruebas), si `SUPABASE_JWT_SECRET` tiene valor, si
`FRONTEND_URL` no es https o si `DATABASE_URL` apunta a `mercado_dev`/`mercado_test` locales.

## 3. Supabase (producción)

1. **Auth → URL Configuration:** *Site URL* = dominio del frontend; *Redirect URLs* = `https://<frontend>/auth/callback` y
   `https://<frontend>/actualizar-contrasena`.
2. **Auth → Providers → Email:** confirmación de correo activada (hoy `mailer_autoconfirm: false`, correcto). Configurar un
   SMTP propio antes de abrir el registro al público (el SMTP integrado de Supabase tiene un límite bajo de envíos).
3. **Storage:** bucket `productos` con lectura pública; la escritura solo la hace la API con la clave de servicio.
4. **Migraciones (con autorización):** desde `backend/`, con `DIRECT_URL` de producción en el entorno:
   `npx prisma migrate status` (revisar) y luego `npx prisma migrate deploy`. Nunca `migrate reset` ni `db push`.
   Antes de una migración destructiva, respaldo de la base.
5. **Sin datos de demostración:** el seed (`ops/demo/demo-db.mjs`) solo acepta `127.0.0.1:55434/mercado_dev`; no se puede
   ejecutar contra Supabase. Las cuentas reales se crean con el registro; los comerciantes y puestos, desde el panel del
   administrador.

## 4. Orden de despliegue

| # | Paso | Verificación |
|---|---|---|
| 1 | CI en verde en el commit a desplegar | GitHub Actions |
| 2 | Migraciones en Supabase (§3.4), con autorización | `prisma migrate status` sin pendientes |
| 3 | Render: crear el Blueprint desde `render.yaml`, cargar variables, desplegar | `GET /api/v1/salud` → 200 `{"estado":"ok","baseDatos":"ok"}` |
| 4 | Vercel: importar el repositorio con Root Directory `frontend`, cargar variables, desplegar | La página de inicio carga datos reales |
| 5 | Actualizar `FRONTEND_URL` en Render con el dominio final de Vercel y redesplegar | Sin errores CORS en la consola |
| 6 | Supabase Auth: URL de redirección (§3.1) | Registro, confirmación, ingreso y recuperación |
| 7 | Pruebas de humo (§5) | Todas pasan |

## 5. Pruebas de humo en producción

- `GET /api/v1/salud` → 200; `GET /api/v1/catalogo/productos` → 200 y **sin** campos de stock (solo `disponible`).
- Registro de un cliente real → correo de confirmación → ingreso → perfil (`/cuenta`) con rol CLIENTE.
- Carrito: agregar, cambiar cantidad, quitar (producto con stock); agotado → «Agotado» y botón deshabilitado.
- Comerciante (creado por el administrador): subir una foto, registrar un ingreso de inventario, ver el stock.
- Un cliente no entra a `/panel/*`; la API responde 403 a operaciones de otro rol.

## 6. Supervisión básica

- **Salud:** health check de Render sobre `/api/v1/salud` (503 si la base no responde) y, opcionalmente, un monitor
  externo de disponibilidad sobre la misma ruta.
- **Registros:** salida estándar de la API en *Logs* de Render; funciones y errores del frontend en Vercel; Auth, base y
  Storage en el panel de Supabase.
- **Reversión:** volver a desplegar el commit anterior en Render y Vercel (las migraciones no se revierten solas).

## 7. Pendiente antes de producción

- ADR de despliegue (proveedores, plan y región, dominio).
- SMTP propio para los correos de Auth.
- Fotografías de producto: solo las que suban los comerciantes (propias o autorizadas). Las fotos de demostración no se
  versionan (`frontend/.gitignore`), así que no llegan a Vercel; además el seed no puede ejecutarse contra Supabase.
- Pedidos y pagos: fuera del MVP (rama `feat/pedidos-backend` sin integrar).

## 8. Comprobaciones de la iteración de roles y fotografías (2026-11-29)

Revisión de **solo lectura** del proyecto Supabase `qcqcifanxiunkzqrjndj` (sin escrituras ni cambios de configuración):

| Aspecto | Estado observado | Acción antes de publicar (requiere autorización) |
|---|---|---|
| Migraciones | Aplicadas las 4 primeras (hasta `20261108000000_carrito`) | Aplicar `20261129000000_puesto_trabajadores` y `20261129010000_procedencia_imagenes` (§3.4); ambas son aditivas (tabla nueva y columnas anulables) |
| Bucket `productos` | Público de lectura; **sin** límite de tamaño ni tipos MIME | Fijar `file_size_limit` = 2 MiB y `allowed_mime_types` = `image/jpeg, image/png, image/webp` (defensa en profundidad: la API ya lo valida) |
| Políticas de `storage.objects` | Ninguna (RLS deniega por defecto): `anon` y `authenticated` no escriben; solo la API con la clave de servicio | Mantener así; no crear políticas de INSERT/UPDATE para `anon` ni `authenticated` |
| RLS en `public` | Activado en todas las tablas del dominio; **desactivado** en `_prisma_migrations` | Activar RLS en `_prisma_migrations` (o revocar su acceso a `anon`/`authenticated`) para no exponer el historial por PostgREST |
| Auth | Firma ES256 (JWKS publicado); registro abierto; confirmación de correo obligatoria | Configurar las URL de redirección (§3.1) y un SMTP propio |

**Cambios de esta iteración que afectan al despliegue**

- Rutas nuevas: `GET/PUT/DELETE /api/v1/puestos/:id/trabajadores[/:usuarioId]` (CORS ya admite `PUT`). Contrato en `backend/openapi/openapi.json` (46 operaciones).
- La subida de fotografías exige `procedencia` (`PROPIA` o `AUTORIZADA`), `confirmacion=true` y, si es autorizada, `detalleProcedencia`; el servidor guarda quién la declaró, la huella SHA-256 y el tamaño. Las imágenes existentes quedan con procedencia `NULL` (desconocida) hasta que el comerciante las sustituya.
- Cabeceras: la API envía `X-Content-Type-Options: nosniff` y `Referrer-Policy: no-referrer` y no envía `X-Powered-By`; el frontend envía `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` y `Permissions-Policy`.
- **Pendiente:** Content-Security-Policy del frontend con los orígenes definitivos (`connect-src` de la API de Render y de `https://<ref>.supabase.co`; `img-src` del Storage).

**Lista final de comprobación**

1. CI en verde (backend: unitarias, e2e, lint y arquitectura; frontend: tipos, lint, unitarias y `next build`).
2. Autorización para migrar → `prisma migrate status` → `prisma migrate deploy` → `status` sin pendientes.
3. Autorización para ajustar el bucket (tamaño y MIME) y la RLS de `_prisma_migrations`.
4. Render: Blueprint `render.yaml` + variables (§2); `GET /api/v1/salud` → 200.
5. Vercel: Root Directory `frontend`, `NEXT_PUBLIC_API_URL` = URL https de Render, claves públicas de Supabase.
6. `FRONTEND_URL` en Render = dominio final de Vercel; Supabase Auth: Site URL y Redirect URLs.
7. Primer administrador: promover UNA cuenta real con `npm run usuarios:promover` (autorización expresa; nunca desde la interfaz).
8. Pruebas de humo (§5) y, además: comerciante sube una foto declarando procedencia; el administrador asigna un trabajador y este registra un ingreso; un comprador que elige «Quiero vender» no entra al panel.
9. Sin datos de demostración en producción (el seed solo acepta `127.0.0.1:55434/mercado_dev`; las cuentas de sesión local solo existen en `api-local`).

## 9. Pedidos y checkout (recojo en el puesto y pago presencial, 2026-11-30)

- **Migración pendiente en Supabase (con autorización):** `20261109000000_pedidos`, recuperada de `feat/pedidos-backend`. Es aditiva: 4 tablas, un enum, `CHECK`, triggers de inmutabilidad y RLS. Tiene fecha anterior a las de noviembre 29: `prisma migrate deploy` la aplica igualmente como pendiente (verificado en `mercado_dev`). Si `feat/pedidos-backend` se integra después, debe conservarse **un solo** directorio con ese nombre.
- **Variables nuevas de la API:** `PEDIDOS_RESERVA_MINUTOS` (plazo para recoger; sin valor, crear pedidos responde 503) y `PEDIDOS_EXPIRACION_SEGUNDOS` (p. ej. `60`; sin valor, los pedidos vencidos no se expiran y su stock queda reservado).
- **Pago:** no hay cobro en línea ni ninguna ruta de pagos. «Entregado» lo registra el puesto al entregar y cobrar; antes de eso el pedido figura con pago pendiente. Integrar Yape, Plin o una pasarela exige definir y aprobar antes el flujo financiero.
- **Pruebas de humo adicionales:** un cliente confirma un pedido de dos puestos; cada comerciante ve solo su parte; prepararlo, marcarlo listo y entregarlo descuenta el stock; cancelar libera la reserva.

## 10. Cierre de pedidos y preparación para producción (2026-11-30)

**Zona horaria (bloqueante si no se cumple).** `@prisma/adapter-pg` 7.10.1 descarta el desfase al leer `timestamptz` y envía las
fechas sin desfase: la aplicación solo es correcta si la sesión de PostgreSQL está en **UTC**. Supabase está en UTC (verificado en
solo lectura por el pooler y la conexión directa). `GET /api/v1/salud` responde **503** si la zona no es UTC, así que Render no da por
bueno un despliegue mal configurado. Las bases locales se pusieron en UTC (`ALTER DATABASE … SET timezone TO 'UTC'`); en
`mercado_dev`, las fechas escritas ANTES de ese cambio con parámetros de Prisma quedaron desplazadas 5 h (datos de desarrollo).

**Migraciones pendientes en Supabase (verificado en solo lectura):** `20261109000000_pedidos`, `20261129000000_puesto_trabajadores`,
`20261129010000_procedencia_imagenes` y `20261129020000_integridad_procedencia_imagenes`. Todas aditivas. Orden: respaldo →
`prisma migrate status` → `prisma migrate deploy` → `status` sin pendientes → `GET /api/v1/salud` = 200.

**Expiración de pedidos (estrategia).**
1. Proceso en la API (`PEDIDOS_EXPIRACION_SEGUNDOS`, recomendado `60`): se pone al día a los 5 s de cada arranque, no guarda estado
   en memoria y cada expiración bloquea su fila y es idempotente: es seguro con reinicios y con varias instancias.
2. Respaldo externo recomendado: **Render Cron Job** cada 5 minutos con `npm run pedidos:expirar` (mismo código; idempotente;
   con base remota exige `NODE_ENV=production`, así nunca se ejecuta por accidente desde un equipo de desarrollo).
3. La API **no arranca** en producción sin `PEDIDOS_RESERVA_MINUTOS` y `PEDIDOS_EXPIRACION_SEGUNDOS` válidas.
4. Plan de Render sin suspensión por inactividad (`starter`): un servicio dormido no expira pedidos hasta despertar.

**Fotografías.** Producción solo recibe fotos de comerciantes con procedencia declarada (propia o autorizada). Las editoriales están
cubiertas por `frontend/lib/procedencia-editorial.test.ts` (entrada, licencia sin «SA», autor, origen, ilustrativa, huella y crédito
visible). Las 13 candidatas de producto de Wikimedia (`specs/004-catalogo-publico/fotografias-inventario.md`) esperan la revisión
visual del responsable (decisión D1); ninguna se descargó.

## 11. Evaluación de publicación: migraciones y `_prisma_migrations` (2026-11-30)

Lectura en Supabase (transacción `read only`, sin cambios):

| Comprobación | Resultado |
|---|---|
| Migraciones aplicadas | 4, hasta `20261108000000_carrito`. Pendientes: `20261109000000_pedidos`, `20261129000000_puesto_trabajadores`, `20261129010000_procedencia_imagenes`, `20261129020000_integridad_procedencia_imagenes` |
| Naturaleza de las pendientes | Aditivas. Tablas nuevas **con** `ENABLE ROW LEVEL SECURITY`; columnas de procedencia que admiten nulos (las filas existentes quedan con `procedencia NULL`, permitido por el `CHECK`); reemplazo de una restricción. Ninguna borra ni reescribe datos |
| Tablas del dominio | RLS activado, sin políticas: `anon`/`authenticated` no leen ni escriben por PostgREST |
| `_prisma_migrations` | **RLS desactivado** y privilegios `SELECT, INSERT, UPDATE, DELETE` para `anon` y `authenticated`. Con la clave pública (que va en el frontend) se puede leer y **alterar** el historial por la API REST; borrar o insertar filas haría que `migrate deploy` repitiera u omitiera migraciones |
| Rol de Prisma | `postgres`, propietario de la tabla y con `bypassrls`: la RLS no le afecta |

> **Corrección (2026-12-02):** la comprobación de solo lectura más reciente muestra que `_prisma_migrations` **tiene RLS activado y sin privilegios para `anon`/`authenticated`**; la fila anterior de esta tabla ya no es correcta. Procedimiento vigente: `procedimiento-migraciones-produccion.md`.

**Recomendación (requiere autorización; no aplicada):**

```sql
ALTER TABLE public._prisma_migrations ENABLE ROW LEVEL SECURITY;   -- sin FORCE: el propietario sigue operando
REVOKE ALL ON public._prisma_migrations FROM anon, authenticated;  -- defensa en profundidad
```

Compatibilidad con Prisma Migrate: `migrate deploy` y `migrate status` se conectan como `postgres`, el propietario de la tabla.
Sin `FORCE ROW LEVEL SECURITY`, el propietario no queda sujeto a RLS, así que siguen funcionando igual. Comprobación posterior: `npx prisma migrate status` con
la `DIRECT_URL` debe listar el mismo historial. Reversión: `ALTER TABLE … DISABLE ROW LEVEL SECURITY; GRANT … TO anon,
authenticated;`.

**Orden sugerido para publicar:** respaldo (`pg_dump`) → `prisma migrate deploy` con `DIRECT_URL` → RLS y `REVOKE` de
`_prisma_migrations` → variables de Render (sección 10) → despliegue de la API (la salud responde 503 si la zona no es UTC)
→ Vercel → pruebas de humo (sección 5). El cobro sigue siendo presencial: no hay rutas ni variables de pagos en línea.

**Comerciantes reales:** procedimiento en `ops/comerciantes/README.md`. No se suben datos de demostración: el seed y las
fotos ilustrativas solo operan sobre `mercado_dev` (guarda `base-desarrollo.mjs`).
