# Procedimiento de migraciones en producción (Supabase)

> **Estado: PREPARADO, NO EJECUTADO.** Ningún paso de esta página se ha aplicado a la base de producción. Cada paso que
> escribe requiere autorización expresa del responsable. Auditoría de origen: `REPORTE_PRE_DESPLIEGUE.md`.

## 0. Situación verificada (solo lectura, 2026-12-02)

| Comprobación | Resultado |
|---|---|
| Migraciones aplicadas en producción | 4 (hasta `20261108000000_carrito`) |
| Migraciones pendientes | 8 (listadas en §3) |
| Tablas de dominio (`usuarios`, `productos`, `pedidos`, …) | **Vacías** (0 filas): no hay datos que una migración pueda perder |
| `auth.users` | 3 cuentas, todas confirmadas, proveedor `email` |
| `public.usuarios` | 0 filas: **las 3 cuentas de Auth no tienen perfil** y la API responde 403 a sus sesiones (ver §6) |
| `_prisma_migrations` | RLS **activado**, sin políticas y **sin privilegios** para `anon`/`authenticated` |
| Bucket `productos` | Público de lectura, sin límite de tamaño ni tipos MIME (pendiente de ajustar, ver §7) |
| Zona horaria de la sesión | UTC (requisito de la API) |
| Esquema de `mercado_dev` frente a `schema.prisma` | Sin diferencias (`prisma migrate diff`, solo lectura); `mercado_dev` tiene las 12 migraciones |

> Corrección: `ops/despliegue/README.md` §11 decía que `_prisma_migrations` tenía RLS desactivado y privilegios para
> `anon`/`authenticated`. La comprobación de hoy muestra lo contrario. Las recomendaciones SQL de esa sección ya no son necesarias.

## 1. Conexión: solo la sesión directa, con TLS verificado

- Las migraciones usan **`DIRECT_URL`** (pooler de sesión, puerto 5432), nunca el pooler transaccional (6543).
- Forma obligatoria (sin valores reales en el repositorio):
  `postgresql://postgres.<ref>:<clave>@aws-0-sa-east-1.pooler.supabase.com:5432/postgres?sslmode=verify-full&sslrootcert=certs/supabase-root-2021-ca.crt`
- Se usa desde `backend/` porque la ruta `certs/…` es relativa al directorio de trabajo.
- El flujo `migraciones-produccion.yml` rechaza la URL si no tiene `verify-full` + `sslrootcert`, o si contiene
  `uselibpqcompat` o `sslaccept`.
- Verificado (solo lectura): `prisma migrate status` con `verify-full` conecta y lista las 8 pendientes.

## 2. Respaldo verificado (obligatorio antes de cualquier escritura)

Herramienta: `pg_dump` 17 (misma versión mayor que el servidor). En Windows está en
`C:\Program Files\PostgreSQL\17\bin\`.

```powershell
# Variable con DIRECT_URL en la sesión; NO imprimirla, NO guardarla en el repositorio.
$env:PGSSLROOTCERT = "D:\LABO_Lizbeth\mercado-mvp-wt\backend\certs\supabase-root-2021-ca.crt"
$dir = "D:\LABO_Lizbeth\respaldos-mercado_prod"          # FUERA del repositorio
New-Item -ItemType Directory -Force $dir | Out-Null
$f = Join-Path $dir ("prod-antes-migraciones-" + (Get-Date -Format "yyyy-MM-ddTHH-mm-ss") + ".dump")
& "C:\Program Files\PostgreSQL\17\bin\pg_dump.exe" "<DIRECT_URL con sslmode=verify-full>" -Fc --no-owner -f $f
(Get-FileHash $f -Algorithm SHA256).Hash.ToLower() + "  " + (Split-Path $f -Leaf) | Set-Content "$f.sha256" -Encoding ascii
```

Comprobaciones del respaldo antes de dar la autorización:
1. `pg_restore --list <archivo>` se lee sin error y contiene las tablas esperadas.
2. El SHA-256 coincide con el archivo `.sha256`.
3. Restaurar en una base **de prueba desechable** (nunca en `mercado_dev` ni en producción) y repetir `--list`.
4. Verificar que el archivo no contiene nombres de Supabase Auth con contraseñas (`auth.users` no se respalda con
   `-n public`; si se respalda todo, tratarlo como dato personal).

## 3. Migraciones pendientes (en orden) y su naturaleza

| # | Migración | Naturaleza | Riesgo |
|---|---|---|---|
| 1 | `20261109000000_pedidos` | Tablas nuevas, enum, CHECK, triggers de inmutabilidad, RLS | Bajo: tablas nuevas |
| 2 | `20261129000000_puesto_trabajadores` | Tabla nueva | Bajo |
| 3 | `20261129010000_procedencia_imagenes` | Columnas nuevas anulables | Bajo |
| 4 | `20261129020000_integridad_procedencia_imagenes` | Sustituye una restricción | Bajo: tablas vacías |
| 5 | `20261201000000_cantidades_decimales` | `INTEGER` → `NUMERIC(12,3)` y restricciones | Bajo: conversión sin pérdida; **bloquea** las tablas mientras reescribe (vacías) |
| 6 | `20261201010000_procedencia_ilustrativa` | `ALTER TYPE … ADD VALUE` | Bajo |
| 7 | `20261202000000_promociones` | Tabla y columnas nuevas en `lineas_pedido` | Bajo: sin borrados |
| 8 | `20261203000000_pagos_en_linea` | Tablas de pagos, triggers de solo inserción | Bajo; **no activa ningún cobro** (ver §8) |

Revisión de sentencias destructivas (`DROP`, `TRUNCATE`, `DELETE`, `UPDATE` de datos): **ninguna** que elimine tablas ni
datos. Los `DROP CONSTRAINT` / `DROP INDEX` van seguidos de su sustitución en la misma migración.

## 4. Aplicación (solo con autorización por escrito)

1. Respaldo verificado (§2) y autorización indicada en el mensaje de aprobación.
2. Revisar el estado: `npx prisma migrate status` (solo lectura).
3. En GitHub: **Actions → Migraciones de producción → Run workflow**, rama `main`, escribir
   `APLICAR` en *aplicar* y `RESPALDO-VERIFICADO` en *respaldo*. El entorno `produccion` pide aprobación de un revisor.
4. El flujo aplica `prisma migrate deploy` y muestra `prisma migrate status` al final.
5. Comprobar: `GET https://<api>/api/v1/salud` → `200 {"estado":"ok","baseDatos":"ok"}`.

Alternativa manual (si GitHub no está disponible), desde `backend/`, con `DIRECT_URL` verificada en el entorno:
`npx prisma migrate deploy` seguido de `npx prisma migrate status`. Nunca `migrate reset`, `db push` ni `migrate dev`.

## 5. Reversión

Las migraciones no se revierten solas. Si una migración falla a mitad, Prisma no la marca como aplicada: corregir y repetir.
Si la aplicación completa causa un problema, la vía es **restaurar el respaldo §2 en una base nueva** y reconfigurar
`DATABASE_URL` tras decidirlo con el responsable. No existen scripts `down` en el proyecto.

## 6. Usuarios existentes (Supabase Auth) y perfiles de la plataforma

La API resuelve cada sesión con `auth_id` → `public.usuarios.auth_id`. Una cuenta sin perfil recibe 403 («Su cuenta no
está vinculada a un perfil»). Las tres cuentas actuales **no tienen perfil**.

- **No se debe insertar ningún usuario ficticio.** Cada perfil debe corresponder a una cuenta real confirmada.
- Propuesta a decidir por el responsable (los roles deben confirmarse por escrito):

| Cuenta de Auth (correo) | Rol propuesto | Cómo se vincula |
|---|---|---|
| jawelin290@gmail.com | ADMINISTRADOR | Vínculo con `authId` = su `sub` |
| easterlyego@gmail.com | COMERCIANTE (titular de B-12) | Vínculo y puesto B-12 existentes en desarrollo |
| lincom039@gmail.com | CLIENTE | Vínculo |

- Obtener el `sub` (`auth.users.id`) en **solo lectura**. El procedimiento equivalente existe solo para `mercado_dev`
  (`npm run db:dev:vincular`, con guarda de base local). **Para producción no hay todavía un script con guarda**; crearlo
  es una tarea aparte que requiere revisión. Mientras tanto, el vínculo se haría con una sentencia `INSERT` revisada
  por el responsable, dentro de una transacción, después del respaldo.
- El primer administrador también puede promoverse con `npm run usuarios:promover -- <correo> ADMINISTRADOR` (requiere
  autorización y la `DATABASE_URL` de producción).
- Los perfiles de comerciante (y su puesto B-12, con sus productos) **no existen en producción**: el catálogo de producción
  empezará vacío, lo cual es coherente con «sin datos de demostración».

## 7. Pendientes de seguridad del esquema (antes de abrir el registro al público)

- **Bucket `productos`:** fijar `file_size_limit` = 2 MiB y `allowed_mime_types` = `image/jpeg, image/png, image/webp`.
  Requiere cambio en Supabase Storage (autorización).
- **Auth:** configurar *Site URL* y *Redirect URLs* con el dominio de Vercel (`/auth/callback` y `/actualizar-contrasena`).
  El registro usa `FRONTEND_URL` + `/auth/callback`; si no está en la lista, Supabase rechaza el enlace de confirmación.
- **SMTP propio:** el integrado tiene un límite bajo de envíos.

## 8. Pagos

La migración 8 crea tablas de pagos, pero **la integración está desactivada por configuración**: sin
`MERCADOPAGO_*` la API muestra solo «pagar al recoger», y producción no admite `MERCADOPAGO_ENTORNO=produccion`.
No se debe definir ninguna variable de Mercado Pago en Render hasta la autorización expresa de ese paso.
