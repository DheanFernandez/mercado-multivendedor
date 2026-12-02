#!/usr/bin/env node
/**
 * Alta de identidades REALES de Supabase Auth en `mercado_dev` (no en producción).
 *
 * Comprobar (solo lectura, sin cambios):
 *   node ops/comerciantes/comprobar-identidad.mjs <UID> [<UID> …]
 *     Supabase Auth (proyecto qcqcifanxiunkzqrjndj): que el UID exista, esté confirmado, no esté bloqueado ni eliminado.
 *     mercado_dev: que ni el UID ni su correo estén ya vinculados.
 *
 * Vincular (SOLO con autorización expresa del responsable para ESE UID y ESE rol):
 *   node ops/comerciantes/comprobar-identidad.mjs <UID> --vincular <ADMINISTRADOR|CLIENTE> --confirmo [--nombres … --apellidos …]
 *     Repite las comprobaciones y, si todas pasan, crea el vínculo con `vincular` (operaciones-demo): el correo se toma de
 *     Supabase (no se transcribe). Nunca modifica una cuenta existente. El comerciante se vincula como CLIENTE y lo da de
 *     alta el administrador desde el panel.
 *
 * En Supabase solo lee `auth.users` de los UID indicados, dentro de una transacción de solo lectura. No imprime credenciales,
 * correos completos ni datos de otras cuentas.
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PROYECTO = 'qcqcifanxiunkzqrjndj';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const pg = createRequire(join(raiz, 'backend', 'package.json'))('pg');
const { exigirBaseDesarrollo } = await import(pathToFileURL(join(raiz, 'backend', 'scripts', 'base-desarrollo.mjs')).href);
const { vincular } = await import(pathToFileURL(join(raiz, 'backend', 'scripts', 'demo', 'operaciones-demo.mjs')).href);

const args = process.argv.slice(2);
const opcion = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const uids = args.filter((a, i) => UUID.test(a) && !args[i - 1]?.startsWith('--'));
const rol = opcion('vincular');
const confirmado = args.includes('--confirmo');
if (uids.length === 0 || (rol && (!['ADMINISTRADOR', 'CLIENTE'].includes(rol) || !confirmado || uids.length !== 1))) {
  console.error('Uso: comprobar-identidad.mjs <UID> [<UID> …]\n     comprobar-identidad.mjs <UID> --vincular <ADMINISTRADOR|CLIENTE> --confirmo [--nombres … --apellidos …]');
  process.exit(2);
}
const ocultar = (e) => (e ? String(e).replace(/^(.).*(@.*)$/, '$1***$2') : '—');

const directa = readFileSync(join(raiz, 'backend', '.env'), 'utf8').match(/^DIRECT_URL=["']?([^"'\r\n]+)/m)?.[1];
if (!directa || new URL(directa).username !== `postgres.${PROYECTO}`) {
  console.error(`ABORTADO: DIRECT_URL no es la del proyecto ${PROYECTO}.`);
  process.exit(2);
}
const local = readFileSync(join(raiz, 'backend', '.env.postgres-local'), 'utf8').match(/^DEV_DATABASE_URL=(.*)$/m)?.[1]?.trim();
const supa = new pg.Client({ connectionString: directa, ssl: { rejectUnauthorized: false } });
const dev = new pg.Client({ connectionString: exigirBaseDesarrollo(process.env.DEV_DATABASE_URL || local) });
await supa.connect();
await dev.connect();
const filas = [];
const aptas = [];
try {
  await supa.query('begin transaction read only');
  for (const uid of uids) {
    const a = (await supa.query(
      `select id::text, email, email_confirmed_at is not null confirmada, (banned_until is not null and banned_until > now()) bloqueada,
              deleted_at is not null eliminada, coalesce(is_anonymous, false) anonima, raw_user_meta_data meta
         from auth.users where id = $1::uuid`, [uid])).rows[0];
    const v = a ? (await dev.query(`select rol::text rol, "authId" = $1 por_uid from usuarios where "authId" = $1 or lower(email) = lower($2)`, [uid, a.email])).rows : [];
    const problemas = [
      !a && 'no existe en Supabase Auth',
      a && !a.email && 'sin correo',
      a && !a.confirmada && 'correo SIN confirmar',
      a?.bloqueada && 'bloqueada',
      a?.eliminada && 'eliminada',
      a?.anonima && 'cuenta anónima',
      v.some((x) => x.por_uid) && `ya vinculada en mercado_dev (rol ${v.find((x) => x.por_uid).rol})`,
      v.some((x) => !x.por_uid) && 'su correo ya pertenece a otra cuenta de mercado_dev',
    ].filter(Boolean);
    filas.push({ uid: `${uid.slice(0, 8)}…`, correo: ocultar(a?.email), confirmada: a ? a.confirmada : '—', resultado: problemas.length ? `NO APTA: ${problemas.join('; ')}` : 'APTA para vincular' });
    if (!problemas.length) aptas.push({ uid, email: a.email, meta: a.meta ?? {} });
  }
  await supa.query('rollback');
  console.table(filas);

  if (rol) {
    const a = aptas[0];
    if (!a) throw new Error('la identidad no es apta: no se vincula nada.');
    const nombres = opcion('nombres') ?? a.meta.nombres ?? a.meta.given_name ?? (rol === 'ADMINISTRADOR' ? 'Administración' : 'Comerciante');
    const apellidos = opcion('apellidos') ?? a.meta.apellidos ?? a.meta.family_name ?? 'del mercado';
    const r = await vincular(dev, { authId: a.uid, email: a.email, nombres, apellidos, rol });
    console.log(`${r.estado}: ${ocultar(r.email)} → rol ${r.rol} en mercado_dev.${rol === 'ADMINISTRADOR' ? ' Tiene permisos GLOBALES de administración.' : ' El administrador debe darlo de alta como comerciante desde el panel.'}`);
  }
} catch (e) {
  await supa.query('rollback').catch(() => {});
  console.error(`ABORTADO: ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
} finally {
  await supa.end();
  await dev.end();
}
