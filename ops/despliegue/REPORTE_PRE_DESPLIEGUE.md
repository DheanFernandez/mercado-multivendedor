# Reporte pre-despliegue · Mercado Multivendedor

Fecha: 2026-12-02 · Rama: `feat/mvp-tienda` (commit base `f622a7a`) · Estado: **técnicamente preparado; NO desplegado**.

Ningún paso que escriba en producción se ha ejecutado: no hay migraciones aplicadas, servicios creados en Render, proyectos
creados en Vercel, `push`, `merge` ni pagos activados.

## 1. Estado inicial

- `origin/develop` contiene la PR #17 (`5794f75`). La referencia local `develop` está atrasada 7 commits (no se modificó).
- `feat/mvp-tienda` tenía el commit de seguridad `f622a7a`, que exigía TLS en `DATABASE_URL`.
- Producción (Supabase, solo lectura): 4 migraciones aplicadas, 8 pendientes, tablas de dominio vacías, 3 cuentas en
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

- Las 8 pendientes son aditivas o de conversión sin pérdida (lista en `procedimiento-migraciones-produccion.md` §3). No hay
  `DROP TABLE`, `TRUNCATE` ni borrados de datos.
- Producción: tablas de dominio vacías, así que ninguna migración puede destruir datos hoy.
- Esquema: `mercado_dev` tiene las 12 migraciones aplicadas y `prisma migrate diff` (solo lectura) contra `schema.prisma`
  sale **vacío**. No se usó shadow DB (la base de pruebas 55433 no está levantada y Docker no está instalado).
- `_prisma_migrations`: RLS activado, sin políticas, sin privilegios para `anon`/`authenticated`.
- **Usuarios:** las 3 cuentas de `auth.users` están confirmadas y **no tienen perfil** en `public.usuarios`. Con el código
  actual, sus sesiones reciben 403. Hay que vincularlas (con roles que confirmes); no se insertó nada.
- Respaldo: **no ejecutado**. El procedimiento está escrito y requiere tu autorización.

## 5. Tarea C · Render

`render.yaml` (commiteado en `6ef0ad0`) cumple: rama `main`, `rootDir: backend`, `npm ci --include=dev && npm run build`
(`--include=dev` porque `NODE_ENV=production` omitiría `@nestjs/cli` y `prisma`), `npm run start:prod`, health check
`/api/v1/salud`, `autoDeployTrigger: checksPass`, sin `preDeployCommand` (las migraciones no se ejecutan solas), sin
variables de Mercado Pago, sin `ALMACEN_LOCAL_DIR`.

Pendientes conocidos:
- La región no se puede cambiar después de crear el servicio. Está en `virginia` (Supabase está en São Paulo).
- `render.staging.yaml` está preparado; el staging necesita un proyecto de Supabase separado, que no existe todavía.
- La expiración de pedidos corre dentro del proceso (cada `PEDIDOS_EXPIRACION_SEGUNDOS`). Un cron opcional está comentado.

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
- **Pendiente en GitHub:** reglas de protección (`ops/despliegue/github/ruleset-*.json`) y el entorno `produccion`. No
  tengo `gh` instalado, así que no puedo aplicarlas ni comprobar el estado real del repositorio.

## 8. Pruebas ejecutadas (árbol real, 2026-12-02)

| Suite | Resultado |
|---|---|
| Backend `prisma:validate`, `build`, `lint`, `arquitectura` | OK |
| Backend `npm test` (unitarias) | **48 archivos, 811 pruebas OK** |
| Backend `test:e2e` (con URLs ficticias, como en CI) | **11 archivos, 146 pruebas OK** |
| Backend `test:jest` | **90 pruebas OK** |
| Backend `test:db` (base de pruebas real) | **No ejecutada**: requiere `mercado-test-db` en el puerto 55433 (Docker, no instalado) |
| Frontend `lint`, `test`, `build` | **OK**: 401 pruebas, 27 rutas |
| Frontend `tsc --noEmit` | OK |
| Playwright `e2e` (red simulada, suite anterior) | 28 OK, 2 fallos **preexistentes** (textos antiguos del rediseño: encabezado de carrito y título de inicio). No los corrige el CI actual. |
| Secretos (`verificar-secretos.sh --local`) | OK |
| `git diff --check` | OK |

## 9. Variables de entorno (solo nombres)

**Render (secretos en el panel, `sync: false`):** `DATABASE_URL` (con `?sslmode=verify-full&sslrootcert=certs/supabase-root-2021-ca.crt`),
`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `FRONTEND_URL`, `PEDIDOS_RESERVA_MINUTOS`.
Fijas en el blueprint: `NODE_ENV`, `NODE_VERSION`, `DATABASE_POOL_MAX`, `SUPABASE_STORAGE_BUCKET`, `PEDIDOS_EXPIRACION_SEGUNDOS`.
**No definir:** `SUPABASE_JWT_SECRET`, `DIRECT_URL`, `ALMACEN_LOCAL_DIR`, `ALMACEN_URL_PUBLICA`, cualquier `MERCADOPAGO_*`.

**Vercel (Production y Preview, con valores distintos por entorno):** `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_ANON_KEY` (la clave publicable).

**GitHub (entorno `produccion`):** `DIRECT_URL` (conexión de sesión con TLS verificado).

## 10. Pasos que requieren tu autorización

1. Commit y `push` de la rama; abrir PR `feat/mvp-tienda` → `develop` (o actualizar `develop` según decidas).
2. Reglas de protección de `main` y `develop` (JSON listo) y crear el entorno `produccion` con revisor requerido.
3. **Respaldo de producción** (`pg_dump` verificado) fuera del repositorio.
4. **Migraciones** de producción (8 pendientes) mediante el workflow, con `APLICAR` y `RESPALDO-VERIFICADO`.
5. Vinculación de las 3 cuentas de Auth a sus perfiles (roles que confirmes; hoy no hay script con guarda para producción).
6. Crear el blueprint de Render y cargar sus secretos.
7. Crear el proyecto de Vercel con Root Directory `frontend` y sus 3 variables.
8. Supabase Auth: *Site URL* y *Redirect URLs*; ajustar el bucket (tamaño y MIME); SMTP propio.
9. Decidir si el staging (`render.staging.yaml`) se crea antes de producción.

## 11. Comandos para iniciar el despliegue (en orden)

```powershell
# 1) Publicar la rama y abrir la PR (requiere autorización)
git push -u origin feat/mvp-tienda
gh pr create --base develop --head feat/mvp-tienda --title "feat: integrar marketplace, promociones, pagos sandbox y CI/CD"

# 2) Respaldo de producción (solo lectura; fuera del repositorio) — ver procedimiento §2
& "C:\Program Files\PostgreSQL\17\bin\pg_dump.exe" "<DIRECT_URL con sslmode=verify-full>" -Fc --no-owner -f "D:\LABO_Lizbeth\respaldos-mercado_prod\prod-antes-migraciones.dump"

# 3) Migraciones: GitHub → Actions → «Migraciones de producción» → Run workflow (rama main)
#    aplicar = APLICAR   respaldo = RESPALDO-VERIFICADO

# 4) Render: New → Blueprint → seleccionar render.yaml; cargar las variables de la sección 9
#    Verificación: curl https://<api>.onrender.com/api/v1/salud  → 200 {"estado":"ok","baseDatos":"ok"}

# 5) Vercel: New Project → Root Directory = frontend; variables NEXT_PUBLIC_* ; deploy de producción desde main
#    Después: FRONTEND_URL en Render = dominio final de Vercel → redeploy de la API
```

## 12. Riesgos y bloqueos reales

- Las 3 cuentas de Auth no pueden entrar hasta tener perfil (ver tarea B).
- `test:db` y las pruebas de base real no se ejecutaron aquí (sin Docker).
- Las pruebas Playwright con red simulada tienen 2 fallos preexistentes (no bloquean el CI actual).
- Protección de rutas del frontend solo en cliente (la API aplica los roles).
- La región de Render no es modificable después de crear el servicio.
- No he probado el arranque en Linux; el riesgo es bajo (ver tarea A).
