# Corrección de seguridad: `public._prisma_migrations` (APLICADA el 01/12/2026)

**Estado:** aplicada en el proyecto `qcqcifanxiunkzqrjndj` con autorización expresa del responsable, mediante
`aplicar-prisma-migrations-rls.mjs aplicar --confirmo`. Alcance: solo esta tabla.

**Verificación posterior:**
- **Tabla:** `rls = true`, sin `FORCE`, ACL `{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}`.
- **Data API con clave pública:** GET, PATCH y DELETE denegados (HTTP 401, `42501`).
- **SQL con `SET LOCAL ROLE`**, en transacciones revertidas: `anon` y `authenticated` reciben `42501` en SELECT, INSERT,
  UPDATE, DELETE y TRUNCATE.
- **Prisma Migrate:** `prisma migrate status` da el mismo resultado que antes (8 migraciones locales, 4 aplicadas y las
  mismas 4 pendientes).
- **Resto de tablas:** sin cambios.

## 1. Situación actual (lectura en Supabase, 30/11/2026)

| Dato | Valor |
|---|---|
| Propietario | `postgres` (no superusuario, `bypassrls = true`). Es el rol con el que se conecta Prisma |
| RLS | Desactivado (`relrowsecurity = false`), sin `FORCE`, 0 políticas, 0 triggers, 0 dependencias |
| ACL | `{postgres=arwdDxtm/postgres, anon=arwdDxtm/postgres, authenticated=arwdDxtm/postgres, service_role=arwdDxtm/postgres}` |
| `anon` | SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER y MAINTAIN, concedidos directamente |
| `authenticated` | Los mismos que `anon` |
| `service_role` | Los mismos; tiene `bypassrls` y solo lo usa el backend: **no se toca** |
| Uso del esquema `public` | `anon` y `authenticated` tienen USAGE; `authenticator` puede asumir `anon`, `authenticated` y `service_role` |
| Data API | `GET /rest/v1/_prisma_migrations` con la clave pública responde **200**: el historial es legible por cualquiera. Con los mismos privilegios se podría modificar, vaciar (TRUNCATE) o borrar |

**Riesgo:** quien manipule la tabla puede hacer que `prisma migrate deploy` repita migraciones ya aplicadas (si borra
filas) u omita migraciones pendientes (si inserta filas falsas). Ninguna función de la aplicación necesita que
`anon` o `authenticated` accedan a esta tabla.

## 2. SQL propuesto (exacto)

Se ejecuta en el editor SQL de Supabase o con `psql` y la `DIRECT_URL`, como `postgres`:

```sql
BEGIN;
-- 1) RLS sin políticas: anon/authenticated no ven ni modifican filas. Sin FORCE: el propietario (postgres, que usa
--    Prisma) no queda sujeto a RLS, y además tiene bypassrls.
ALTER TABLE public._prisma_migrations ENABLE ROW LEVEL SECURITY;
-- 2) Sin privilegios para los roles de la Data API (defensa en profundidad: la Data API devuelve 401 o 403).
REVOKE ALL PRIVILEGES ON TABLE public._prisma_migrations FROM anon, authenticated;
COMMIT;
```

No modifica `service_role`, `postgres`, el esquema ni los privilegios por defecto ni ninguna otra tabla.

### Comprobación inmediata (SQL, solo lectura)

```sql
SELECT relrowsecurity AS rls, relforcerowsecurity AS forzado, relacl::text AS acl
  FROM pg_class WHERE oid = 'public._prisma_migrations'::regclass;
-- Esperado: rls = true, forzado = false, acl = {postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}
SELECT r.rolname, has_table_privilege(r.oid, 'public._prisma_migrations', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS algun_privilegio
  FROM pg_roles r WHERE r.rolname IN ('anon', 'authenticated');
-- Esperado: false en ambos
```

### Comprobación por la Data API

```bash
node ops/seguridad/comprobar-prisma-migrations.mjs despues
# Opcional, con una sesión propia: TOKEN_AUTENTICADO=<access_token> node ops/seguridad/comprobar-prisma-migrations.mjs despues
```

El comando espera GET, PATCH y DELETE **denegados** para `anon` (y para `authenticated` si se da el token). Las
escrituras filtran por una migración inexistente, así que no podrían modificar nada aunque fallara la corrección.

### Compatibilidad con Prisma Migrate

```bash
cd backend && npx prisma migrate status    # con DIRECT_URL de producción; debe listar el mismo historial
```

Ensayo local en `mercado_test`, en un esquema desechable ya eliminado, con un propietario **sin** `bypassrls` y sin ser
superusuario, es decir, más restringido que `postgres` en Supabase: **10/10 comprobaciones correctas**.
- `migrate deploy` inicial: correcto.
- Con RLS activado, el propietario lee las 8 filas y puede registrar una migración.
- `migrate status`: al día. `migrate deploy`: sin pendientes ni errores.
- Prisma detecta una migración pendiente con la RLS activada.
- La reversión deja RLS y ACL idénticos.

La denegación para `anon` y `authenticated` no se pudo simular en local, porque la cuenta local no puede crear roles.
Se verifica con la Data API después de aplicar el cambio.

## 3. Reversión (exacta al estado actual)

```sql
BEGIN;
GRANT ALL PRIVILEGES ON TABLE public._prisma_migrations TO anon, authenticated;   -- arwdDxtm, como antes
ALTER TABLE public._prisma_migrations DISABLE ROW LEVEL SECURITY;
COMMIT;
```

## 4. Orden recomendado

1. Ejecutar `node ops/seguridad/comprobar-prisma-migrations.mjs antes`: debe responder 200 (ya comprobado: expuesta).
2. Ejecutar el SQL de la sección 2 y la comprobación SQL.
3. Ejecutar `node ops/seguridad/comprobar-prisma-migrations.mjs despues` y `npx prisma migrate status`.
4. Si algo falla, aplicar la sección 3.

Nota aparte, fuera de este alcance: las tablas del dominio también conservan privilegios para `anon` y `authenticated`,
aunque la RLS sin políticas las protege. Revocarlos sería otra decisión, que debe tomarse por separado.
