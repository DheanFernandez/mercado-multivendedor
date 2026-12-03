# Auditoría pre-despliegue · rama `main` (commit `3ef4acc`)

Fecha: 2026-12-02 · Modo: solo lectura (ningún archivo del repositorio modificado salvo este informe; sin operaciones de git; sin migraciones aplicadas en la nube) · Shell: PowerShell · Node v24.13.1 / npm 11.8.0 · Docker 29.8.0

## 1. Veredicto: AMARILLO

**El código está en verde; la configuración externa no.** Todas las comprobaciones de calidad, las 12 migraciones desde cero y las pruebas de base real pasan, y el CI de GitHub del commit `3ef4acc` terminó en `success`. No hay ningún bloqueante de código. Lo que impide iniciar el despliegue hoy es de **configuración y autorización**, no de software:

1. El plan de Render de `render.yaml` es de pago (`starter`) y la decisión es `free`; con `free` hace falta un keepalive que **no existe** (B1).
2. En GitHub no existe el entorno `produccion` ni el secreto `DIRECT_URL`, y no hay ninguna regla de protección: el flujo «Migraciones de producción» no puede usarse tal como está documentado (B2).
3. El respaldo verificado de producción (`pg_dump`) sigue sin hacerse (B3).

Resueltos B1–B3 y siguiendo el orden de la sección 9, el veredicto pasa a **VERDE**. Las observaciones (sección 5) no bloquean.

## 2. Tabla de checks

| # | Check | Resultado | Evidencia (comando → cifra) |
|---|---|---|---|
| 1 | CI de GitHub en `main` | OK | `gh run list --branch main` → CI de `3ef4acc`: `success`; trabajos secretos, backend, frontend y `ci-ok` en `success`; `atribucion` omitido (correcto en un push) |
| 2 | Backend `npm ci` | OK | exit 0 (advertencias `EBADENGINE` por Node local 24.13.1; ver O10) |
| 3 | Backend `prisma:validate` | OK | exit 0 |
| 4 | Backend `lint` (oxlint) | OK | 0 errores, 21 advertencias (`require-array-sort-compare` en `test/*.db-spec.ts`) |
| 5 | Backend `build` (`nest build`) | OK | exit 0 |
| 6 | Backend dependency-cruiser (`npm run arquitectura`) | OK | **0 violaciones** (179 módulos, 687 dependencias) |
| 7 | Backend pruebas unitarias con cobertura (`test:cov`) | OK | 48 archivos, **811/811**; cobertura solo unitarias: sentencias 66,13 % (2673/4042), ramas 68,95 %, funciones 53,05 %, líneas 67,63 % |
| 8 | Backend `test:e2e` | OK | 11 archivos, **146/146** (con variables ficticias, como en CI) |
| 9 | Backend cobertura global (`test:cov:todo`, umbrales del CI) | OK | 59 archivos, **957/957**; sentencias 77,46 % (3131/4042), ramas 72,58 % (1922/2648), funciones 77,26 %, líneas 80,27 % (2629/3275) |
| 10 | Backend `test:jest` (ejecutor adicional) | OK | 6 suites, **90/90** |
| 11 | Backend `test:db` (PostgreSQL 17 desechable, puerto 55433) | OK | migraciones aplicadas desde cero + 19 archivos, **228/228** |
| 12 | Frontend `npm ci` | OK | exit 0; `npm audit --omit=dev` → 0 vulnerabilidades |
| 13 | Frontend `lint` (eslint) | OK | exit 0, sin hallazgos |
| 14 | Frontend pruebas unitarias | OK | `npm test` → 33 archivos, **401/401** |
| 15 | Frontend cobertura | OK (corregido, ver §10) | Con `@vitest/coverage-v8` ^4.1.12: sentencias 86,84 % (1703/1961), ramas 83,60 % (1509/1805), funciones 83,01 % (484/583), líneas 89,87 % (1429/1590) |
| 16 | Frontend `build` (Next 16.4.5) | OK | exit 0, 27 páginas estáticas generadas |
| 17 | Frontend `test:e2e` (Playwright, red simulada) | **2 fallos preexistentes** | 28 pasan, 2 fallan: `carrito.spec.ts:126` e `inicio.spec.ts:59` (mismo resultado que `REPORTE_PRE_DESPLIEGUE.md` §8; el CI no ejecuta esta suite) |
| 18 | Migraciones desde cero | OK | `migrate deploy` en la base desechable: «12 migrations found … All migrations have been successfully applied» |
| 19 | Migraciones aditivas | OK (análisis estático + `test:db`) | ver sección 3 |
| 20 | `migrate status` contra Supabase (solo lectura) | OK | 12 en el repo, **4 aplicadas, 8 pendientes** (lista en la sección 3). Salida de Prisma con código 1: es lo normal con pendientes |
| 21 | Árbol de trabajo tras la auditoría | OK | `git status --short` vacío; el contenedor `mercado-test-db`, su red y su volumen se eliminaron con `npm run db:test:down` (los demás contenedores de Docker no se tocaron) |

## 3. Migraciones

**Aplicadas en Supabase (4):** `20261105000000_usuarios_comerciantes_puestos`, `20261106000000_productos_categorias`, `20261107000000_inventario`, `20261108000000_carrito`.

**Pendientes en Supabase (8)**, orden de aplicación de `migrate deploy`:

| # | Migración | Qué hace | ¿Pierde datos? |
|---|---|---|---|
| 1 | `20261109000000_pedidos` | 4 tablas, enum, `CHECK`, triggers de inmutabilidad, RLS | No (tablas nuevas) |
| 2 | `20261129000000_puesto_trabajadores` | Tabla nueva | No |
| 3 | `20261129010000_procedencia_imagenes` | Columnas nuevas anulables | No |
| 4 | `20261129020000_integridad_procedencia_imagenes` | Sustituye un `CHECK` (`DROP CONSTRAINT` + `ADD CONSTRAINT` en la misma transacción) | No |
| 5 | `20261201000000_cantidades_decimales` | `INTEGER` → `NUMERIC(12,3)` con `USING …::numeric(12,3)`; reemplaza 3 `CHECK` | No (todo entero cabe; reescribe y bloquea las tablas mientras dura) |
| 6 | `20261201010000_procedencia_ilustrativa` | `ALTER TYPE … ADD VALUE` | No |
| 7 | `20261202000000_promociones` | Tabla nueva, 3 columnas nuevas en `lineas_pedido` (`DEFAULT`/anulables), reemplaza un `CHECK` y un índice único | No |
| 8 | `20261203000000_pagos_en_linea` | 3 tablas nuevas, triggers de solo inserción, RLS | No; no activa ningún cobro |

Revisión de las 12 migraciones (`grep` de `DROP`, `TRUNCATE`, `DELETE FROM`, `UPDATE`, `ALTER COLUMN … TYPE`, `RENAME`): **ningún** `DROP TABLE`, `DROP COLUMN`, `TRUNCATE`, `DELETE` ni `UPDATE` de datos. Los únicos `DROP` son 5 `CONSTRAINT` y 1 `INDEX`, cada uno sustituido en la misma migración. **Conclusión: las 8 son aditivas o de conversión sin pérdida.**

Límite de esta verificación: la comprobación es estática más las 228 pruebas de `test:db`. **No** cargué filas de ejemplo en la base desechable antes de migrar, y no consulté si las tablas de dominio de producción siguen vacías (lo afirman `procedimiento-migraciones-produccion.md` §0 y `REPORTE_PRE_DESPLIEGUE.md` §1, con fecha de hoy; no lo re-verifiqué porque solo estaba autorizado `migrate status`). Con tablas vacías la conversión `INTEGER → NUMERIC` no puede perder nada.

## 4. Revisión por área

### 4.1 Render (`render.yaml`)

| Aspecto | Estado | Comentario |
|---|---|---|
| `plan` | **`starter`** (de pago) | Deseado: `free`. Diff en la sección 6 |
| `region` | `virginia` | Supabase está en São Paulo; Render no tiene región allí. **No se puede cambiar después de crear el servicio** |
| `branch` / `autoDeployTrigger` | `main` / `checksPass` | Correcto. El check agregado es `ci-ok` (existe y pasa en `3ef4acc`) |
| Node | `NODE_VERSION: "24"` | Correcto; coincide con el CI (`node-version: 24`) |
| Build | `npm ci --include=dev && npm run build` | Correcto: con `NODE_ENV=production` `npm ci` omitiría `@nestjs/cli`/`prisma`, que necesitan `nest build` y el `postinstall` |
| Start | `npm run start:prod` (`node dist/main`) | Correcto. `rootDir: backend` hace que `certs/…` resuelva |
| Health check | `/api/v1/salud` | Existe; responde 200 con BD viva **y** sesión en UTC; 503 si no |
| Migraciones | Sin `preDeployCommand` | Correcto: las migraciones no corren solas |
| Pagos | Sin `MERCADOPAGO_*` | Correcto: sin credenciales no se arranca ningún temporizador de conciliación (`ConciliacionPeriodicaPagos` sale en `onModuleInit` si `entorno === null`) |
| Referencia rota | Cabecera cita `ops/despliegue/flujo-cicd.md` | **Ese archivo no existe** (ver O1) |

**Qué se pierde con el plan `free`** (según la [documentación de Render recogida por varias fuentes](https://render.com/articles/platforms-with-a-real-free-tier-for-developers-in-2026); confirmar en el panel de Render antes de decidir):

- El servicio se **suspende tras 15 min sin tráfico entrante** y la primera petición posterior tarda ~30–60 s en despertarlo (la primera carga del catálogo o el login del usuario se perciben como una caída).
- **Mientras duerme no corre la expiración de pedidos.** El temporizador de `ExpiracionPeriodicaPedidos` vive dentro del proceso: un pedido de puesto vencido no se expira y su stock **sigue reservado** hasta que algo despierte la API. Al despertar se pone al día a los 5 s del arranque (`setTimeout 5_000` en `onModuleInit`), es idempotente y bloquea la fila, así que no hay duplicados ni pérdida; el efecto es **retraso**, no corrupción.
- El **cron de respaldo** (`pedidos:expirar`) no es opción: los Cron Jobs de Render son de pago y en `render.yaml` está comentado.
- **750 horas gratuitas por mes y por workspace**: un solo servicio encendido todo el mes consume 744 h (mes de 31 días), así que cabe **uno**. Un segundo servicio gratuito (p. ej. `render.staging.yaml`) agotaría las horas y Render suspendería ambos hasta el mes siguiente. Un keepalive mantiene el servicio despierto pero **consume** esas horas.
- Reinicios más frecuentes: cada despertar es un arranque en frío con la guarda de producción y la conexión perezosa a la base.

**Keepalive de GitHub Actions: NO existe.** Solo hay `ci.yml` y `migraciones-produccion.yml`; ningún archivo contiene `schedule:` ni `keepalive` (el único `cron` está comentado en `render.yaml`). Por lo tanto, hoy no hay nada que «apunte a la API». Propuesta (sección 6, diff 2): `GET {API_URL}/api/v1/salud` cada 10 min contra una variable de repositorio `API_URL`. Limitaciones a tener en cuenta: GitHub retrasa o salta ejecuciones programadas bajo carga; en repositorios públicos (este lo es) GitHub **desactiva los flujos programados tras 60 días sin actividad en el repositorio**; y el ping a `/salud` consulta la base, lo que de paso mantiene activa la base de Supabase.

### 4.2 Arranque en producción (`validar-produccion.ts`, `main.ts`)

La API **no arranca** con `NODE_ENV=production` si falla cualquiera de estas condiciones (lista completa del archivo):

| Variable | Obligatoria | Formato exigido por la guarda | Origen del valor |
|---|---|---|---|
| `NODE_ENV` | Sí | `production` (fija en el blueprint) | Blueprint |
| `DATABASE_URL` | Sí | URL válida; no local; la base no puede terminar en `mercado_dev`/`mercado_test`; **`sslmode=verify-full` + `sslrootcert` no vacío**; sin `uselibpqcompat` ni `sslaccept=accept_invalid_certs`. Forma esperada: `…pooler.supabase.com:6543/postgres?sslmode=verify-full&sslrootcert=certs/supabase-root-2021-ca.crt` | Supabase → Connect → Transaction pooler |
| `SUPABASE_URL` | Sí | `https://<ref>.supabase.co`; https y no local | Supabase → Project Settings → Data API |
| `FRONTEND_URL` | Sí | origen **https** no local, sin ruta (único origen que admite CORS) | URL de producción de Vercel |
| `PEDIDOS_RESERVA_MINUTOS` | Sí | entero de 1 a 99 999 999 | Decisión del responsable (plazo para recoger el pedido) |
| `PEDIDOS_EXPIRACION_SEGUNDOS` | Sí | entero de 10 a 86 400 | Fija en el blueprint (`60`) |
| `SUPABASE_JWT_SECRET` | **Debe estar vacía/ausente** | — (producción verifica con JWKS ES256) | No definir |
| `ALMACEN_LOCAL_DIR` | **Debe estar vacía/ausente** | — (las fotos van a Supabase Storage) | No definir |
| `MERCADOPAGO_ENTORNO` | **Debe estar ausente** | `produccion` → rechazado; `prueba` exige además `MERCADOPAGO_PRUEBA_EN_PRODUCCION=si` | No definir (pagos en línea desactivados) |

Lo que la guarda **no** comprueba (y la API usa de todos modos): `SUPABASE_ANON_KEY` (registro de clientes), `SUPABASE_SERVICE_ROLE_KEY` (invitaciones y Storage) y `SUPABASE_STORAGE_BUCKET` (por defecto `productos`). Si faltan, la API **arranca** y `/salud` da 200, pero el registro, las invitaciones y las subidas de fotos responden 503 (ver O4). El **puerto 6543** del pooler tampoco se valida: lo comprueba solo el procedimiento, no el código.

**CORS:** `main.ts` habilita un único origen, `FRONTEND_URL` sin barras finales, con métodos `GET, POST, PATCH, PUT, DELETE` y cabeceras `Authorization, Content-Type`. Si `FRONTEND_URL` no está definida no se habilita CORS (y en producción la guarda ni siquiera deja arrancar). Debe coincidir **exactamente** con el origen de Vercel (esquema + dominio, sin ruta ni `/`).

**Pagos:** `PaymentsModule` está cargado y expone rutas `/api/v1/pagos/*`, pero sin credenciales queda en «solo pago al recoger» y sin temporizadores. Compatible con la guarda.

### 4.3 Vercel

- `frontend/vercel.json`: `installCommand: npm ci`; `buildCommand: node scripts/verificar-entorno-build.mjs && npm run build`; `ignoreCommand: node scripts/vercel-ignorar-rama.mjs`. **Root Directory debe ser `frontend`** (la configuración y los scripts viven ahí).
- `vercel-ignorar-rama.mjs` (¿qué ramas despliegan?): construye (a) **siempre en Production** (`VERCEL_ENV=production`); (b) `main` y `develop`; (c) cualquier rama con pull request abierto (`VERCEL_GIT_PULL_REQUEST_ID`); (d) cuando falta información (rama vacía). **Omite** el resto (ramas sin PR). En la práctica: `main` → producción; `develop` y las PR → Preview.
- `verificar-entorno-build.mjs` (solo actúa cuando `VERCEL=1`; mi `npm run build` local no lo ejecuta): **exige** `NEXT_PUBLIC_API_URL` y `NEXT_PUBLIC_SUPABASE_URL` como URL **https públicas** (no localhost/127.0.0.1/::1/0.0.0.0) y `NEXT_PUBLIC_SUPABASE_ANON_KEY` no vacía y que **no** sea una clave de servicio (`sb_secret_…` o JWT con `role=service_role`). **Rechaza** que existan en Vercel `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `DATABASE_URL`, `DIRECT_URL`, `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET`, `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, y cualquier `NEXT_PUBLIC_*` con nombre de secreto (`SECRET`, `SERVICE_ROLE`, `PRIVATE`, `ACCESS_TOKEN`, `PASSWORD`, `WEBHOOK`).
- Consecuencia: **las tres variables deben cargarse también en el entorno Preview**, o el build de `develop`/PR falla. Y como la API solo admite el origen de producción por CORS, las previews no podrán llamar a la API (O8).

### 4.4 Supabase: lo que falta configurar

Solo pude leer el estado de migraciones; **el resto no está verificado por mí** (lo recojo de `README.md` §8 y `procedimiento-migraciones-produccion.md` §0, con fecha 2026-11-29/12-02). Cada punto necesita una acción o comprobación manual en el panel:

| Ajuste | Estado documentado | Qué hacer |
|---|---|---|
| Bucket `productos` | Público de lectura, **sin** límite de tamaño ni tipos MIME | Fijar `file_size_limit` = 2 MiB (2 097 152 bytes) y `allowed_mime_types` = `image/jpeg, image/png, image/webp` (defensa en profundidad: la API ya valida y el `CHECK` de la BD limita a 2 097 152 bytes) |
| Políticas de `storage.objects` | Ninguna (RLS deniega a `anon`/`authenticated`) | Mantener así; no crear políticas de escritura para `anon` ni `authenticated` |
| Auth → URL Configuration | Sin configurar | *Site URL* = dominio de producción de Vercel; *Redirect URLs* = `https://<frontend>/auth/callback` y `https://<frontend>/actualizar-contrasena`. El registro envía `FRONTEND_URL/auth/callback` y la recuperación usa `window.location.origin/actualizar-contrasena`; sin esta lista los correos de confirmación fallan |
| Auth → SMTP | Sin configurar | SMTP propio antes de abrir el registro (el integrado tiene un límite bajo) |
| Zona horaria | UTC (verificado el 2026-11-30, solo lectura) | **No hay que hacer nada**, pero `/salud` responde 503 si deja de serlo, y Render no daría por bueno el despliegue |
| RLS de `_prisma_migrations` | **Activado**, sin privilegios para `anon`/`authenticated` (corrección del 2026-12-02) | Nada que hacer. `README.md` §11 sigue afirmando lo contrario salvo una nota de corrección (O2) |
| Cuentas | 3 en `auth.users`, confirmadas, **sin perfil** en `public.usuarios` | Ver O9: sus sesiones reciben 403 |

### 4.5 Vigencia de `ops/despliegue/README.md` y `REPORTE_PRE_DESPLIEGUE.md`

| Documento | Afirmación | ¿Vigente? |
|---|---|---|
| README §7 | «Pedidos y pagos: fuera del MVP (rama `feat/pedidos-backend` sin integrar)» | **Obsoleta**: pedidos, promociones y pagos están integrados en `main` |
| README §8 (tabla) | Migraciones aplicadas «las 4 primeras»; pendientes solo 2 | **Obsoleta**: pendientes son 8 |
| README §9 | Migración pendiente `20261109000000_pedidos`; «no hay cobro en línea ni ninguna ruta de pagos» | Parcial/**obsoleta**: existen rutas de pagos (desactivadas por configuración) |
| README §10 | «Migraciones pendientes: 4»; plan `starter` | **Obsoleta** (8 pendientes; el plan cambia a `free`) |
| README §11 | Tabla con `_prisma_migrations` sin RLS | **Corregida** solo por una nota; el SQL recomendado ya no hace falta |
| README §2 | Tabla de variables de Render | **Incompleta**: faltan `PEDIDOS_RESERVA_MINUTOS`/`PEDIDOS_EXPIRACION_SEGUNDOS`, `NODE_VERSION`, `DATABASE_POOL_MAX`; dice que `DIRECT_URL` va en Render (el blueprint a propósito no la define) y la guarda de arranque descrita omite TLS, pedidos y Mercado Pago |
| README §1 | Build `npm ci && npm run build` | **Obsoleta**: es `npm ci --include=dev && npm run build` |
| REPORTE | Rama `feat/mvp-tienda`, commit base `f622a7a`; paso 1 «push y abrir PR» | **Obsoleta**: ya está integrada (PR #18, `3ef4acc`) |
| REPORTE §8 | `test:db` «no ejecutada (Docker no instalado)» | **Obsoleta**: hoy 228/228 con Docker |
| REPORTE §8 | 811 unitarias, 146 e2e, 90 jest, 401 frontend, 28 Playwright OK + 2 fallos | **Vigente** (las cifras coinciden exactamente con las de hoy) |
| REPORTE §4/§5/§9 | 8 migraciones pendientes, TLS verify-full, variables | **Vigente** (confirmado con `migrate status`) |
| REPORTE §7/§10 | «Pendiente en GitHub: reglas y entorno `produccion`» | **Vigente y confirmado**: `gh api` → 0 rulesets, 0 entornos, `main` sin protección (B2) |
| REPORTE §10 | Paso del respaldo, vinculación de 3 cuentas | **Vigente** (no se ha hecho) |

## 5. Hallazgos

### BLOQUEANTES (impiden iniciar el despliegue)

**B1. Plan de Render y keepalive.** `render.yaml` declara `plan: starter` (de pago) y la decisión es `free`; con `free` la API duerme a los 15 min y no existe ningún keepalive (ni otro flujo programado). Sin ambos cambios el despliegue no cumple lo decidido (coste) o, al aplicar solo el plan, la API queda dormida y la expiración de pedidos se retrasa. **Acción:** aplicar los diffs 1 y 2 (sección 6) por git antes de crear el Blueprint (Render lee `render.yaml` de `main`), y crear la variable de repositorio `API_URL` tras conocer la URL de Render. No dejar `render.staging.yaml` encendido a la vez (superaría las 750 h).

**B2. GitHub sin entorno `produccion`, sin secreto `DIRECT_URL` y sin protección de ramas.** Comprobado de solo lectura con `gh api`: `rulesets` → `[]`; `environments` → `total_count: 0`; `branches/main/protection` → 404. El flujo `migraciones-produccion.yml` declara `environment: produccion`: si el entorno no existe GitHub lo crea **sin revisores requeridos** (se pierde la aprobación manual) y el job aborta porque `DIRECT_URL` no existe. **Acción:** crear el entorno `produccion` con revisor obligatorio y el secreto `DIRECT_URL` (conexión de sesión, puerto 5432, con `?sslmode=verify-full&sslrootcert=certs/supabase-root-2021-ca.crt`), y aplicar `ops/despliegue/github/ruleset-main.json` / `ruleset-develop.json`. Alternativa documentada: migrar a mano (`procedimiento-migraciones-produccion.md` §4), con la misma exigencia de respaldo.

**B3. Respaldo verificado de producción sin hacer.** El workflow exige escribir `RESPALDO-VERIFICADO` y el procedimiento exige `pg_dump` verificado y restaurado en una base desechable antes de migrar. No existe (el propio reporte lo marca como no ejecutado). **Acción:** hacerlo antes del paso de migraciones; no puedo comprobarlo desde aquí.

### OBSERVACIONES (no bloquean)

- **O1. `ops/despliegue/flujo-cicd.md` no existe** (sin historial en git) y lo citan 7 archivos: `render.yaml`, `ci.yml`, `migraciones-produccion.yml`, `dependabot.yml`, `frontend/.env.example`, `vercel-ignorar-rama.mjs` y `verificar-entorno-build.mjs`. Quien siga las instrucciones no encontrará el procedimiento. Escribirlo, o repuntar las referencias a `ops/despliegue/README.md`.
- **O2. `ops/despliegue/README.md` desactualizado** (tabla de la sección 4.5). Propuesta de diff 3. No se tocó `docs/01-analisis-de-sistema/`.
- **O3. `REPORTE_PRE_DESPLIEGUE.md` desactualizado** en rama, `test:db` y primer paso (4.5).
- **O4. La guarda de arranque no cubre `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` ni el puerto 6543.** Una variable olvidada deja la API «sana» (`/salud` 200) pero con registro, invitaciones y subida de fotos fallando con 503. Mitigar con la lista de la sección 7 y la prueba de humo. Endurecer la guarda sería un cambio de código fuera de esta auditoría.
- **O5. `npm audit --omit=dev` backend: 4 vulnerabilidades** (1 crítica, 3 altas): `cross-spawn` 7.0.0–7.0.6 (inyección de comandos **solo en Windows** al lanzar `.bat`) y `effect` ≤3.22.0 (ReDoS en `Schema.TemplateLiteral`) arrastrada por la CLI de `prisma`/`@prisma/config`. Son rutas de herramientas de build/CLI, no del manejo de peticiones, y Render ejecuta Linux; `npm audit fix --force` propone bajar a `prisma@6.12.0` (rotura), por eso no se recomienda. Revisar cuando Prisma publique la corrección. Frontend: 0.
- **O6. Cobertura:** el backend solo mide 67,63 % de líneas con unitarias; el 80,27 % es la suma de unitarias y HTTP con repositorios en memoria. El frontend **no tiene cobertura medible** (falta `@vitest/coverage-v8`).
- **O7. El `.env` local** tiene `DATABASE_URL` por el pooler 6543 pero **sin** `sslmode=verify-full` (ni `DIRECT_URL`), y mi `prisma migrate status` usó esa conexión (solo lectura). No copiar el `.env` local a Render: la guarda lo rechazaría. Para `migrate`, `usuarios:promover` y `pg_dump` en producción usar siempre la URL con `verify-full` (el script `promover-rol` no valida TLS por sí mismo).
- **O8. Previews de Vercel:** CORS admite un único origen, así que `develop`/PR no podrán llamar a la API de producción; además sus tres `NEXT_PUBLIC_*` son obligatorias o el build falla. Cargar valores https válidos en Preview y asumir que serán solo visuales, o dejar de desplegar Preview.
- **O9. Cuentas de Auth huérfanas:** 3 usuarios confirmados en `auth.users` sin fila en `public.usuarios` reciben 403. No hay script con guarda para vincularlos. El primer administrador sale de `usuarios:promover`, que **solo actualiza un perfil existente**: registrar una cuenta nueva con la interfaz (o decidir qué hacer con esas tres, con autorización) y promoverla. Si se quiere reutilizar alguno de esos correos hay que comprobar antes cómo responde el registro.
- **O10. Node local 24.13.1** da advertencias `EBADENGINE` (algunas dependencias de herramientas piden ≥24.15); Render y el CI usan el último 24.x, así que no afecta.
- **O11. Swagger UI y el JSON de la API (`/api/docs`, `/api/docs-json`) quedan públicos en producción** salvo `OPENAPI_HABILITADO=false`. `render.yaml` no fija la variable. Decisión del responsable.
- **O12. Frontend Playwright:** 2 fallos preexistentes (textos del rediseño); el CI no los ejecuta. No bloquean, pero corregir o retirar los dos casos.
- **O13. Las 21 advertencias de oxlint** son de `.db-spec.ts` (`sort` sin comparador); no afectan al código desplegado.
- **O14. Vercel Hobby** es de uso no comercial; verificar el plan si el marketplace va a operar comercialmente.

## 6. Cambios propuestos (NO aplicados)

**Diff 1 · `render.yaml`: plan `starter` → `free`**

```diff
--- a/render.yaml
+++ b/render.yaml
@@ services:
     rootDir: backend
     branch: main
-    plan: starter # sin suspensión por inactividad: la expiración de pedidos corre dentro del proceso
+    plan: free # se suspende a los 15 min sin tráfico: el keepalive (.github/workflows/keepalive.yml) lo despierta cada 10 min;
+    # mientras duerme no corre la expiración de pedidos (se pone al día a los 5 s de despertar). 750 h/mes: un solo servicio gratuito.
     # Supabase está en São Paulo (sa-east-1) y Render no tiene región allí; Virginia es la más cercana disponible.
```

(El bloque comentado del cron también dice `plan: starter`; es correcto, porque los Cron Jobs de Render no son gratuitos. `render.staging.yaml` conserva `starter`: no crearlo con `free` a la vez que producción.)

**Diff 2 · archivo nuevo `.github/workflows/keepalive.yml`**

```diff
--- /dev/null
+++ b/.github/workflows/keepalive.yml
@@ -0,0 +1,22 @@
+# Mantiene despierta la API gratuita de Render (se suspende a los 15 min sin tráfico). GET /api/v1/salud cada 10 min.
+# Requiere la variable de REPOSITORIO API_URL (Settings → Secrets and variables → Actions → Variables), p. ej. https://mercado-api.onrender.com
+# Nota: GitHub desactiva los flujos programados tras 60 días sin actividad en el repositorio y puede retrasar ejecuciones.
+name: Keepalive API
+
+on:
+  schedule:
+    - cron: "*/10 * * * *"
+  workflow_dispatch:
+
+permissions: {}
+
+jobs:
+  ping:
+    runs-on: ubuntu-latest
+    timeout-minutes: 3
+    steps:
+      - name: GET /api/v1/salud
+        env:
+          API_URL: ${{ vars.API_URL }}
+        run: |
+          test -n "$API_URL" || { echo "Falta la variable de repositorio API_URL."; exit 1; }
+          curl --fail --silent --show-error --max-time 90 --retry 2 --retry-delay 10 --output /dev/null "${API_URL%/}/api/v1/salud"
```

**Diff 3 · `ops/despliegue/README.md`: puntos que quedaron obsoletos** (resumen de los hunks necesarios)

```diff
--- a/ops/despliegue/README.md
+++ b/ops/despliegue/README.md
@@ §1 Piezas
-| API NestJS (monolito) | Render (Web Service) | `backend/` | [`render.yaml`](../../render.yaml): `npm ci && npm run build`, ...
+| API NestJS (monolito) | Render (Web Service, plan free + keepalive) | `backend/` | [`render.yaml`](../../render.yaml): `npm ci --include=dev && npm run build`, ...
@@ §2 Render (añadir filas)
+| `PEDIDOS_RESERVA_MINUTOS` | Entero de minutos | Obligatoria: la API no arranca sin ella |
+| `PEDIDOS_EXPIRACION_SEGUNDOS` | `60` | Fija en el blueprint |
+| `NODE_VERSION` / `DATABASE_POOL_MAX` | `24` / `10` | Fijas en el blueprint |
-| `DIRECT_URL` | Conexión de sesión (5432) | Solo migraciones (ver `prisma.config.ts`) |
+| `DIRECT_URL` | **No definir en Render** | Solo migraciones; vive como secreto del entorno `produccion` de GitHub |
@@ §7 Pendiente antes de producción
-- Pedidos y pagos: fuera del MVP (rama `feat/pedidos-backend` sin integrar).
+- Pedidos, promociones y pagos están integrados en `main`. Los pagos en línea quedan DESACTIVADOS (sin `MERCADOPAGO_*`).
@@ §8/§9/§10/§11 (listas de migraciones pendientes)
-Pendientes: ... (2 / 1 / 4 migraciones)
+Pendientes en Supabase (verificado el 2026-12-02): las 8 de `20261109000000_pedidos` a `20261203000000_pagos_en_linea`.
@@ §9 y §11
-no hay cobro en línea ni ninguna ruta de pagos
+existen rutas de pagos, pero sin `MERCADOPAGO_*` no se cobra en línea
@@ §10.4
-Plan de Render sin suspensión por inactividad (`starter`): ...
+Plan `free`: la API se suspende sin tráfico; el keepalive la despierta y la expiración se pone al día a los 5 s del arranque.
```

## 7. Variables

### Render (servicio `mercado-api`)

| Variable | Tipo | De dónde sacar el valor |
|---|---|---|
| `DATABASE_URL` | Secreto (`sync: false`) | Supabase → botón **Connect** → *Transaction pooler* (puerto **6543**); codificar la contraseña (`/`→`%2F`, `@`→`%40`) y añadir `?sslmode=verify-full&sslrootcert=certs/supabase-root-2021-ca.crt` |
| `SUPABASE_URL` | Pública (`sync: false`) | Supabase → Project Settings → Data API → *Project URL* (`https://<ref>.supabase.co`) |
| `SUPABASE_ANON_KEY` | Pública | Supabase → Project Settings → API Keys → *Publishable key* (`sb_publishable_…`) |
| `SUPABASE_SERVICE_ROLE_KEY` | **Secreto** | Supabase → Project Settings → API Keys → *Secret key* (`sb_secret_…`). Solo en Render |
| `FRONTEND_URL` | Pública | Dominio de producción de Vercel (`https://<proyecto>.vercel.app`, sin `/` final). Provisional al crear Render; definitiva tras crear Vercel |
| `PEDIDOS_RESERVA_MINUTOS` | Pública | Decisión del responsable (plazo para recoger el pedido, en minutos) |
| `NODE_ENV` = `production`, `NODE_VERSION` = `24`, `DATABASE_POOL_MAX` = `10`, `SUPABASE_STORAGE_BUCKET` = `productos`, `PEDIDOS_EXPIRACION_SEGUNDOS` = `60` | Fijas | Ya en `render.yaml`; no se cargan a mano |
| *(Opcional)* `OPENAPI_HABILITADO` = `false` | Pública | Decisión del responsable (O11) |
| **No definir:** `SUPABASE_JWT_SECRET`, `DIRECT_URL`, `ALMACEN_LOCAL_DIR`, `ALMACEN_URL_PUBLICA`, `MERCADOPAGO_*`, `PAGOS_CONCILIACION_SEGUNDOS` | — | La guarda o el diseño las rechazan |

`PORT` lo inyecta Render y `main.ts` lo lee.

### Vercel (Root Directory `frontend`; cargar en **Production** y en **Preview**)

| Variable | De dónde sacar el valor |
|---|---|
| `NEXT_PUBLIC_API_URL` | URL https del servicio de Render (`https://<servicio>.onrender.com`), sin `/` final |
| `NEXT_PUBLIC_SUPABASE_URL` | La misma `https://<ref>.supabase.co` de la API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → *Publishable key* (`sb_publishable_…`). **Nunca** la `sb_secret_…` (el build lo rechaza) |

No definir en Vercel ninguna variable de servidor (lista de la sección 4.3).

### GitHub

| Dónde | Nombre | De dónde sacar el valor |
|---|---|---|
| Entorno `produccion` → *Secrets* | `DIRECT_URL` | Supabase → Connect → *Session pooler* (puerto **5432**) + `?sslmode=verify-full&sslrootcert=certs/supabase-root-2021-ca.crt` |
| Repositorio → *Variables* | `API_URL` | URL https de Render (para el keepalive) |

## 8. Fuentes consultadas para la parte externa

Documentación de Render sobre el plan gratuito recopilada por terceros (suspensión a los 15 min, ~1 min de arranque en frío, 750 h/mes por workspace): [Render · plataformas con nivel gratuito real en 2026](https://render.com/articles/platforms-with-a-real-free-tier-for-developers-in-2026) y [Render Free vs Starter en 2026](https://actualdatabase.com/render-free-vs-starter-pricing/). Verificar las cifras vigentes en el panel de Render.

## 9. Orden exacto de pasos para el despliegue

Cada paso que escribe en la nube requiere la autorización del responsable. El git lo hace el responsable a mano.

1. **Decidir y aplicar los diffs 1, 2 y (idealmente) 3** en una rama → PR a `develop` → PR a `main`. Esperar el CI en verde en el commit que llegue a `main` (`ci-ok`). Ningún servicio se crea antes de que `render.yaml` diga `free`.
2. **GitHub:** crear el entorno `produccion` (revisor obligatorio) y su secreto `DIRECT_URL`; aplicar `ruleset-main.json` y `ruleset-develop.json` (si se aplican ahora, los pasos 1 y siguientes deben ir por PR).
3. **Supabase (configuración previa):** bucket `productos` con límite de 2 MiB y tipos `image/jpeg, image/png, image/webp`; confirmar zona horaria UTC; no crear políticas de escritura en `storage.objects`.
4. **Respaldo:** `pg_dump -Fc` de producción con `DIRECT_URL` `verify-full`, SHA-256, `pg_restore --list` y restauración en una base desechable (procedimiento §2). Solo entonces vale `RESPALDO-VERIFICADO`.
5. **Migraciones (antes de la API, porque la API nueva consulta tablas que aún no existen):** Actions → «Migraciones de producción» → rama `main`. Primera ejecución **sin** escribir nada en `aplicar` (solo muestra el estado: deben salir las 8 pendientes). Segunda: `aplicar = APLICAR` y `respaldo = RESPALDO-VERIFICADO`, con la aprobación del revisor. Comprobar que el estado final no tiene pendientes.
6. **Render:** New → Blueprint desde `render.yaml` (rama `main`). Cargar `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `PEDIDOS_RESERVA_MINUTOS` y un `FRONTEND_URL` https provisional (la guarda exige uno al arrancar). Desplegar y comprobar `GET /api/v1/salud` → `200 {"estado":"ok","baseDatos":"ok"}`. Si da 503: o la base no responde o la zona no es UTC.
7. **Vercel:** importar el repositorio, Root Directory `frontend`, rama de producción `main`, cargar las 3 `NEXT_PUBLIC_*` en Production y Preview con la URL de Render del paso 6. Desplegar; el build ejecuta la guarda de entorno.
8. **Render, `FRONTEND_URL` definitiva** = dominio final de Vercel (sin `/`), y redeploy manual. Comprobar que no hay errores de CORS en la consola del navegador.
9. **Supabase Auth:** *Site URL* y *Redirect URLs* (`/auth/callback`, `/actualizar-contrasena`); SMTP propio antes de abrir el registro.
10. **Keepalive:** crear la variable de repositorio `API_URL` con la URL de Render; ejecutar el flujo «Keepalive API» manualmente (*Run workflow*) y comprobar que termina en verde.
11. **Primer administrador:** registrar una cuenta nueva desde la interfaz, confirmar el correo, y promoverla con `npm run build && npm run usuarios:promover -- <correo> ADMINISTRADOR` desde `backend/`, con una `DATABASE_URL` de producción **con `verify-full`** (autorización expresa; nunca desde la interfaz). Decidir qué hacer con las 3 cuentas huérfanas (O9).
12. **Pruebas de humo** (`README.md` §5 y §8): salud 200; catálogo sin campos de stock; registro → correo → ingreso → perfil; carrito; comerciante sube una foto declarando procedencia; un cliente no entra a `/panel/*` y la API responde 403 a otro rol; pedido de un cliente de dos puestos y expiración.
13. **Esperar 20 min sin tráfico propio** y comprobar que el keepalive mantiene la API despierta (respuesta de `/salud` en menos de 2 s).
14. **Reversión (si algo falla):** volver a desplegar el commit anterior en Render y Vercel; las migraciones **no** se revierten solas (restaurar el respaldo del paso 4 solo con autorización).

## 10. Correcciones aplicadas (2026-12-02)

Aplicadas solo en archivos locales (sin operaciones de git, sin migraciones en Supabase, sin secretos).

| Hallazgo | Cambio |
|---|---|
| B1 · plan y keepalive | `render.yaml`: `plan: free` con comentario (el keepalive lo mantiene despierto; la expiración de pedidos puede retrasarse si duerme). Nuevo `.github/workflows/keepalive.yml`: cada 10 min + `workflow_dispatch`, `curl` a `${{ vars.API_URL }}/api/v1/salud` con 90 s de límite y 3 reintentos; sin `API_URL` termina en éxito con aviso; permisos `contents: read` |
| O1 · referencias rotas | Creado `ops/despliegue/flujo-cicd.md` (ramas, CI `ci-ok`, Render `checksPass`, Vercel, migraciones manuales con autorización); con él quedan resueltas las 7 referencias |
| O2 · README | `ops/despliegue/README.md`: 8 migraciones pendientes, pedidos y promociones en el MVP, pagos en línea desactivados (sin `MERCADOPAGO_*`), plan free + keepalive, build con `--include=dev`, variables de pedidos, `DIRECT_URL` fuera de Render, migraciones a mano en el primer despliegue |
| O3 · reporte | `ops/despliegue/REPORTE_PRE_DESPLIEGUE.md`: rama `main`/`3ef4acc`, `test:db` 228/228, mismo contenido de plan, keepalive, migraciones y estado de GitHub |
| O6 · cobertura frontend | `@vitest/coverage-v8` ^4.1.12 como devDependency (misma mayor que `vitest`). Cobertura: **líneas 89,87 %**, sentencias 86,84 %, ramas 83,60 %, funciones 83,01 % |

**Nueva verificación tras los cambios:**

| Comprobación | Resultado |
|---|---|
| Backend `lint` | 0 errores (solo advertencias `.db-spec.ts`) |
| Backend `build` | OK |
| Backend `npm test` | 48 archivos, **811/811** |
| Backend `test:e2e` | 11 archivos, **146/146** |
| Frontend `lint` | OK |
| Frontend `build` | OK |
| Frontend `npm test` (con cobertura) | 33 archivos, **401/401**; `npm audit --omit=dev`: 0 vulnerabilidades |

Sin cambios: B2 (entorno `produccion`, `DIRECT_URL`, reglas de rama) y B3 (respaldo verificado) siguen requiriendo acciones del responsable; el veredicto pasa a VERDE al resolverlos. La variable de repositorio `API_URL` debe crearse tras conocer la URL de Render.
