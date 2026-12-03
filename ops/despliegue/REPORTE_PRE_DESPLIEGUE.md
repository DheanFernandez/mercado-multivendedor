# Reporte pre-despliegue · Mercado Multivendedor

Fecha: 2026-12-02 · Rama: `main` (commit `3ef4acc`, PR #18 integrada) · Estado: **técnicamente preparado; NO desplegado**.

Ningún paso que escriba en producción se ha ejecutado: no hay migraciones aplicadas, servicios creados en Render, proyectos
creados en Vercel, `push`, `merge` ni pagos activados.

## 1. Estado inicial

- `feat/mvp-tienda` ya está integrada en `main` (PR #18, `3ef4acc`), con el commit de seguridad `f622a7a` que exige TLS en `DATABASE_URL`.
- El MVP incluye **pedidos y promociones**. Los **pagos en línea** están en el código pero **desactivados en producción** (sin `MERCADOPAGO_*`: solo pago al recoger).
- Producción (Supabase, solo lectura): 4 migraciones aplicadas, **8 pendientes** (de `20261109000000_pedidos` a `20261203000000_pagos_en_linea`), tablas de dominio vacías, 3 cuentas en
  `auth.users` sin perfil en `public.usuarios`.

## 2. Problemas identificados y corregidos

| # | Problema | Gravedad | Corrección |
|---|---|---|---|
| 1 | La guarda de producción **aceptaba `sslmode=require&uselibpqcompat=true`**: cifra, pero no verifica el certificado (con pg 8 `require` se convierte en verificación completa solo si no hay `uselibpqcompat`). | Alta | La guarda exige ahora `sslmode=verify-full` + `sslrootcert`; rechaza `uselibpqcompat` y `sslaccept=accept_invalid_certs`. Pruebas nuevas, incluida la huella de la CA. |
| 2 | `migraciones-produccion.yml` exigía `sslmode=require` en `DIRECT_URL`, contrario a lo anterior. No había confirmación de respaldo. | Media | El job valida `DIRECT_URL` (verify-full + CA, sin `uselibpqcompat`/`sslaccept`) y exige la entrada `RESPALDO-VERIFICADO` antes de aplicar. Se quitó el `|| true` del estado previo. |
| 3 | `ops/despliegue/README.md` §11 afirmaba que `_prisma_migrations` tenía RLS desactivado y privilegios públicos. | Media (documental) | Corrección añadida; el estado real es RLS activado y sin privilegios. |
| 4 | El procedimiento de migración de producción no existía por escrito. | Media | `ops/despliegue/procedimiento-migraciones-produccion.md`. |
| 5 | `ops/despliegue/propuestas/tls-base-de-datos.patch` ya está incluido en `f622a7a`. | Baja | Queda sin versionar y sin tocar; se puede eliminar cuando lo decidas. |

## 3. Tarea A · TLS

Cómo se construye la conexión: `PrismaService` → `PrismaPg({ connectionString })` (`@prisma/adapter-pg` 7.10.1) → `pg.Pool`
(pg 8.23.1, pg-connection-string 2.14.1). La URL se pasa sin reescribir, así que `sslmode`/`sslrootcert` de la URL son los
que mandan. `DIRECT_URL` la usa solo el CLI de Prisma.

Pruebas (solo lectura, contra Supabase):

| Prueba | Resultado |
|---|---|
| `pg` sin parámetros | Conecta **sin cifrar** (no aceptable) |
| `sslmode=require` sin `uselibpqcompat` | Falla: `SELF_SIGNED_CERT_IN_CHAIN` (node-pg lo trata como verify-full y no tiene la raíz) |
| `sslmode=verify-full&sslrootcert=certs/supabase-root-2021-ca.crt` | **Conecta, TLSv1.3, certificado verificado** |
| `PrismaClient` + adapter con `verify-full` (camino real de la app) | **OK**, zona horaria UTC, base `postgres` |
| `prisma migrate status` con `DIRECT_URL` verify-full | **OK** (12 migraciones en el repo, 8 pendientes) |
| `prisma migrate status` con `sslaccept=strict` | Falla (P1011): no usar |

Rutas del certificado: `sslrootcert` es relativo al directorio de trabajo. Windows: probado. Render ejecuta el arranque con
`rootDir: backend`, así que la ruta `certs/…` resuelve igual. **No he podido probar en Linux**; la diferencia es solo de
separadores y la prueba de la CA se ejecuta en cada CI.

Certificado: `backend/certs/supabase-root-2021-ca.crt`, CA raíz de Supabase 2021, vence 2031-04-26, sin clave privada,
huella SHA-256 `80:70:25:AD:…:CA:FA`.

Arranque en modo producción (sin escribir en ninguna base):

- Base local (`mercado_dev`) → **rechazado** por la guarda.
- `DATABASE_URL` sin TLS → **rechazado** (`exit 1`).
- Configuración válida con host remoto inalcanzable → arranca, `/api/v1/salud` responde **503** `{"estado":"degradado"}`,
  proceso vivo, cabeceras `X-Content-Type-Options` y `Referrer-Policy`, sin `X-Powered-By`.

## 4. Tarea B · Migraciones

- Las 8 pendientes (`20261109` a `20261203`) son aditivas o de conversión sin pérdida (lista en `procedimiento-migraciones-produccion.md` §3). No hay
  `DROP TABLE`, `TRUNCATE` ni borrados de datos.
- Producción: tablas de dominio vacías, así que ninguna migración puede destruir datos hoy.
- Esquema: `mercado_dev` tiene las 12 migraciones aplicadas y `prisma migrate diff` (solo lectura) contra `schema.prisma`
  sale **vacío**. Con Docker, las 12 migraciones se aplican desde cero en una base desechable (`test:db`, 228/228).
- `_prisma_migrations`: RLS activado, sin políticas, sin privilegios para `anon`/`authenticated`.
- **Usuarios:** las 3 cuentas de `auth.users` están confirmadas y **no tienen perfil** en `public.usuarios`. Con el código
  actual, sus sesiones reciben 403. Hay que vincularlas (con roles que confirmes); no se insertó nada.
- Respaldo: **no ejecutado**. El procedimiento está escrito y requiere tu autorización.
- **Primer despliegue: migraciones a mano**, en este orden: respaldo `pg_dump` verificado → `prisma migrate status` → `prisma migrate deploy` → `prisma migrate status` (sin pendientes) → desplegar la API.

## 5. Tarea C · Render

`render.yaml` (commiteado en `6ef0ad0`) cumple: rama `main`, `rootDir: backend`, `npm ci --include=dev && npm run build`
(`--include=dev` porque `NODE_ENV=production` omitiría `@nestjs/cli` y `prisma`), `npm run start:prod`, health check
`/api/v1/salud`, `autoDeployTrigger: checksPass`, sin `preDeployCommand` (las migraciones no se ejecutan solas), sin
variables de Mercado Pago, sin `ALMACEN_LOCAL_DIR`.

Pendientes conocidos:
- La región no se puede cambiar después de crear el servicio. Está en `virginia` (Supabase está en São Paulo).
- `render.staging.yaml` está preparado; el staging necesita un proyecto de Supabase separado, que no existe todavía.
- **Plan `free`** (decidido el 2026-12-02): la API se suspende a los 15 min sin tráfico. `.github/workflows/keepalive.yml` hace `GET /api/v1/salud` cada 10 min (requiere la variable de repositorio `API_URL`; sin ella termina con un aviso). Si duerme, la expiración de pedidos (dentro del proceso) se retrasa y se pone al día a los 5 s de despertar. 750 h/mes: un solo servicio gratuito (no encender `render.staging.yaml` a la vez).
- Flujo completo: `ops/despliegue/flujo-cicd.md`.

## 6. Tarea D · Vercel

- `frontend/vercel.json`: `installCommand: npm ci`; `buildCommand`: guarda de entorno + `npm run build`; `ignoreCommand`
  solo construye `main`, `develop` y ramas con pull request.
- Guarda de entorno (`scripts/verificar-entorno-build.mjs`): exige `NEXT_PUBLIC_API_URL` https y no local, rechaza una clave
  de servicio en `NEXT_PUBLIC_SUPABASE_ANON_KEY` y rechaza secretos del servidor definidos en Vercel.
- Build de producción: **OK** (27 rutas). ESLint: **OK**. Vitest: **401/401**.
- Auth: el cliente de Supabase usa solo la clave pública y guarda la sesión en el navegador. **No hay `middleware.ts` ni
  `proxy.ts`**: la protección de `/panel/*` es del cliente, y la API es quien aplica los roles. Riesgo aceptado para el MVP;
  conviene anotarlo.
- Redirecciones: el registro envía `FRONTEND_URL` + `/auth/callback`; la recuperación usa `window.location.origin` +
  `/actualizar-contrasena`. Ambas URL deben estar en la lista de Supabase Auth.
- Imágenes de producto: `<img>` directo, sin `remotePatterns`. Correcto.
- Sin fotos de categoría ni de vista previa en producción (verificado en la entrega anterior).

## 7. Tarea E · CI/CD

- `ci.yml`: trabajos `secretos`, `atribucion` (solo PR), `backend`, `frontend` y `ci-ok`. `ci-ok` exige `success` en los
  obligatorios (probado con 13 combinaciones). `atribucion` exige `success` en PR y `skipped` en push.
- `migraciones-produccion.yml`: solo `main`, entorno `produccion` con revisor, dos confirmaciones (`APLICAR` y
  `RESPALDO-VERIFICADO`), `DIRECT_URL` TLS validado. Validado el YAML y la lógica de la comprobación.
- Ramas: `main` (producción) ← `develop` (integración) ← `feat/*`. Render despliega `main`; Vercel solo `main` en
  producción y previews de PR.
- **Pendiente en GitHub (comprobado con `gh api`: 0 rulesets, 0 entornos, `main` sin protección):** reglas de protección
  (`ops/despliegue/github/ruleset-*.json`) y el entorno `produccion` con el secreto `DIRECT_URL` (solo si se usa el flujo; en el primer despliegue se migra a mano). Flujo documentado en `flujo-cicd.md`.

## 8. Pruebas ejecutadas (árbol real, 2026-12-02)

| Suite | Resultado |
|---|---|
| Backend `prisma:validate`, `build`, `lint`, `arquitectura` | OK |
| Backend `npm test` (unitarias) | **48 archivos, 811 pruebas OK** |
| Backend `test:e2e` (con URLs ficticias, como en CI) | **11 archivos, 146 pruebas OK** |
| Backend `test:jest` | **90 pruebas OK** |
| Backend `test:db` (PostgreSQL 17 desechable) | **228/228** (migraciones desde cero + 19 archivos) |
| Frontend `lint`, `test`, `build` | **OK**: 401 pruebas, 27 rutas; cobertura (`@vitest/coverage-v8`): líneas 89,87 % |
| Frontend `tsc --noEmit` | OK |
| Playwright `e2e` (red simulada, suite anterior) | 28 OK, 2 fallos **preexistentes** (textos antiguos del rediseño: encabezado de carrito y título de inicio). No los corrige el CI actual. |
| Secretos (`verificar-secretos.sh --local`) | OK |
| `git diff --check` | OK |

## 9. Variables de entorno (solo nombres)

**Render (secretos en el panel, `sync: false`; sin `MERCADOPAGO_*`: pagos en línea desactivados):** `DATABASE_URL` (con `?sslmode=verify-full&sslrootcert=certs/supabase-root-2021-ca.crt`),
`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `FRONTEND_URL`, `PEDIDOS_RESERVA_MINUTOS`.
Fijas en el blueprint: `NODE_ENV`, `NODE_VERSION`, `DATABASE_POOL_MAX`, `SUPABASE_STORAGE_BUCKET`, `PEDIDOS_EXPIRACION_SEGUNDOS`.
**No definir:** `SUPABASE_JWT_SECRET`, `DIRECT_URL`, `ALMACEN_LOCAL_DIR`, `ALMACEN_URL_PUBLICA`, cualquier `MERCADOPAGO_*`.

**Vercel (Production y Preview, con valores distintos por entorno):** `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_ANON_KEY` (la clave publicable).

**GitHub:** entorno `produccion` → secreto `DIRECT_URL` (conexión de sesión con TLS verificado; solo para el flujo de migraciones); repositorio → variable `API_URL` (URL de Render, para el keepalive).

## 10. Pasos que requieren tu autorización

1. Integrar en `main` (por PR) los cambios de plan `free`, keepalive y documentación; esperar `ci-ok` en verde.
2. Reglas de protección de `main` y `develop` (JSON listo) y crear el entorno `produccion` con revisor requerido.
3. **Respaldo de producción** (`pg_dump` verificado) fuera del repositorio.
4. **Migraciones** de producción (8 pendientes, `20261109` a `20261203`), **a mano** en este primer despliegue: `pg_dump` → `status` → `deploy` → `status`.
5. Vinculación de las 3 cuentas de Auth a sus perfiles (roles que confirmes; hoy no hay script con guarda para producción).
6. Crear el blueprint de Render (plan `free`) y cargar sus secretos; luego crear la variable `API_URL` y probar «Keepalive API».
7. Crear el proyecto de Vercel con Root Directory `frontend` y sus 3 variables.
8. Supabase Auth: *Site URL* y *Redirect URLs*; ajustar el bucket (tamaño y MIME); SMTP propio.
9. Decidir si el staging (`render.staging.yaml`) se crea antes de producción.

## 11. Comandos para iniciar el despliegue (en orden)

```powershell
# 1) Integrar los cambios por PR hasta main (lo hace el responsable) y esperar ci-ok en verde

# 2) Respaldo de producción (solo lectura; fuera del repositorio) — ver procedimiento §2
& "C:\Program Files\PostgreSQLin\pg_dump.exe" "<DIRECT_URL con sslmode=verify-full>" -Fc --no-owner -f "D:\LABO_Lizbethespaldos-mercado_prod\prod-antes-migraciones.dump"

# 3) Migraciones a mano (con autorización), desde backend/ y con DIRECT_URL de producción (verify-full) en el entorno
npx prisma migrate status    # deben salir las 8 pendientes
npx prisma migrate deploy
npx prisma migrate status    # sin pendientes

# 4) Render: New → Blueprint → seleccionar render.yaml (plan free); cargar las variables de la sección 9
#    Verificación: curl https://<api>.onrender.com/api/v1/salud  → 200 {"estado":"ok","baseDatos":"ok"}

# 5) Vercel: New Project → Root Directory = frontend; variables NEXT_PUBLIC_* ; deploy de producción desde main
#    Después: FRONTEND_URL en Render = dominio final de Vercel → redeploy de la API

# 6) GitHub: variable de repositorio API_URL = URL de Render → Actions → «Keepalive API» → Run workflow
```

## 12. Riesgos y bloqueos reales

- Las 3 cuentas de Auth no pueden entrar hasta tener perfil (ver tarea B).
- Plan `free`: la API puede dormir si el keepalive falla (GitHub retrasa o desactiva flujos programados tras 60 días sin actividad); la expiración de pedidos se retrasaría.
- Las pruebas Playwright con red simulada tienen 2 fallos preexistentes (no bloquean el CI actual).
- Protección de rutas del frontend solo en cliente (la API aplica los roles).
- La región de Render no es modificable después de crear el servicio.
- No he probado el arranque en Linux; el riesgo es bajo (ver tarea A).
