#!/usr/bin/env node
/**
 * Aplica (o revierte) en Supabase la corrección de `public._prisma_migrations` descrita en prisma-migrations-rls.md.
 * SOLO con aprobación expresa del responsable. Guardas:
 *  - exige `--confirmo` y que la conexión (DIRECT_URL de backend/.env) sea de Supabase con el usuario `postgres`;
 *  - antes de cambiar nada comprueba que el estado sea EXACTAMENTE el revisado (propietario, RLS, ACL, 0 políticas);
 *    si difiere, aborta sin tocar nada;
 *  - una sola transacción; verifica el resultado DENTRO de ella y hace ROLLBACK si no es el esperado.
 * No imprime la URL ni credenciales.
 *
 *   node ops/seguridad/aplicar-prisma-migrations-rls.mjs aplicar --confirmo
 *   node ops/seguridad/aplicar-prisma-migrations-rls.mjs revertir --confirmo
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ACL_ACTUAL = '{postgres=arwdDxtm/postgres,anon=arwdDxtm/postgres,authenticated=arwdDxtm/postgres,service_role=arwdDxtm/postgres}';
const ACL_CORREGIDO = '{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}';
const [accion, confirmo] = process.argv.slice(2);
if (!['aplicar', 'revertir'].includes(accion) || confirmo !== '--confirmo') {
  console.error('Uso: aplicar-prisma-migrations-rls.mjs <aplicar|revertir> --confirmo');
  process.exit(2);
}
const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const pg = createRequire(join(raiz, 'backend', 'package.json'))('pg');
const env = readFileSync(join(raiz, 'backend', '.env'), 'utf8');
const url = (env.match(/^DIRECT_URL=["']?([^"'\r\n]+)/m) ?? [])[1];
if (!url || !/supabase\.(co|com)/.test(url)) {
  console.error('ABORTADO: falta DIRECT_URL de Supabase en backend/.env.');
  process.exit(2);
}
const db = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await db.connect();
const estado = async () =>
  (await db.query(`select pg_get_userbyid(relowner) dueno, relrowsecurity rls, relforcerowsecurity forzado, relacl::text acl,
     (select count(*) from pg_policies where schemaname = 'public' and tablename = '_prisma_migrations')::int politicas,
     has_table_privilege('anon', oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') anon,
     has_table_privilege('authenticated', oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') authenticated
     from pg_class where oid = 'public._prisma_migrations'::regclass`)).rows[0];
try {
  const yo = (await db.query('select current_user u')).rows[0].u;
  if (yo !== 'postgres') throw new Error(`conexión como ${yo}, se esperaba postgres`);
  const antes = await estado();
  const previsto = accion === 'aplicar' ? { rls: false, acl: ACL_ACTUAL } : { rls: true, acl: ACL_CORREGIDO };
  if (antes.dueno !== 'postgres' || antes.forzado || antes.politicas !== 0 || antes.rls !== previsto.rls || antes.acl !== previsto.acl) {
    throw new Error(`el estado actual no es el revisado; no se cambia nada: ${JSON.stringify(antes)}`);
  }
  await db.query('begin');
  if (accion === 'aplicar') {
    await db.query('ALTER TABLE public._prisma_migrations ENABLE ROW LEVEL SECURITY');
    await db.query('REVOKE ALL PRIVILEGES ON TABLE public._prisma_migrations FROM anon, authenticated');
  } else {
    await db.query('GRANT ALL PRIVILEGES ON TABLE public._prisma_migrations TO anon, authenticated');
    await db.query('ALTER TABLE public._prisma_migrations DISABLE ROW LEVEL SECURITY');
  }
  const despues = await estado();
  const filas = (await db.query('select count(*)::int n from public._prisma_migrations')).rows[0].n;
  const correcto = accion === 'aplicar'
    ? despues.rls && !despues.forzado && despues.acl === ACL_CORREGIDO && !despues.anon && !despues.authenticated && filas === 4
    : !despues.rls && despues.acl === ACL_ACTUAL && despues.anon && despues.authenticated;
  if (!correcto) {
    await db.query('rollback');
    throw new Error(`resultado inesperado; ROLLBACK: ${JSON.stringify(despues)}`);
  }
  await db.query('commit');
  console.log(`${accion === 'aplicar' ? 'Corrección aplicada' : 'Reversión aplicada'}.`);
  console.table([{ momento: 'antes', ...antes }, { momento: 'después', ...(await estado()) }]);
  console.log(`El propietario (postgres) sigue leyendo el historial: ${filas} migraciones.`);
} catch (e) {
  await db.query('rollback').catch(() => {});
  console.error(`ABORTADO: ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
} finally {
  await db.end();
}
