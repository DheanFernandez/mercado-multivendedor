#!/usr/bin/env node
/**
 * Revincula un usuario LOCAL de `mercado_dev` con una identidad NUEVA de Supabase Auth, cuando la original fue eliminada.
 * Conserva el usuario local (mismo `id`): sus pedidos, historial y rol quedan intactos; solo cambia `authId`.
 *
 *   node ops/comerciantes/revincular-identidad.mjs --usuario <correo|id> --nuevo-uid <UID>            # SIMULA (solo lectura)
 *   node ops/comerciantes/revincular-identidad.mjs … --confirmo                                        # aplica
 *   … --cambiar-correo            la identidad nueva usa OTRO correo: también se actualiza el del usuario local
 *   … --autorizo-administrador    obligatorio si el usuario local es ADMINISTRADOR (la identidad nueva heredará ese poder)
 *
 * Condiciones (todas deben cumplirse; si alguna falla no se cambia nada):
 *  1. El usuario local existe, está ACTIVO y su `authId` ya NO existe en Supabase Auth (ni es una cuenta de demostración).
 *  2. El UID nuevo existe en Supabase Auth, con el correo confirmado, sin bloqueo, no eliminado y no anónimo.
 *  3. El UID nuevo no está vinculado a ningún otro usuario local.
 *  4. El correo de Supabase coincide con el del usuario local; si no, hace falta `--cambiar-correo` y que el correo nuevo no
 *     lo use otro usuario local.
 * Nunca modifica el rol, ni Supabase Auth, ni auth.users. La actualización es una sola transacción con comprobación del
 * `authId` anterior (si cambió mientras tanto, se deshace). Al aplicar, guarda un registro con el UID anterior y el nuevo en
 * `../respaldos-mercado/revinculaciones/` (fuera del repositorio) para conservar la trazabilidad. Solo opera en `mercado_dev`.
 */
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PROYECTO = 'qcqcifanxiunkzqrjndj';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const opcion = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const usuarioArg = String(opcion('usuario') ?? '').trim().toLowerCase();
const nuevoUid = String(opcion('nuevo-uid') ?? '').trim().toLowerCase();
const aplicar = args.includes('--confirmo');
const cambiarCorreo = args.includes('--cambiar-correo');
const autorizaAdmin = args.includes('--autorizo-administrador');
if (!usuarioArg || !UUID.test(nuevoUid)) {
  console.error('Uso: revincular-identidad.mjs --usuario <correo|id> --nuevo-uid <UID> [--cambiar-correo] [--autorizo-administrador] [--confirmo]');
  process.exit(2);
}
const { exigirBaseDesarrollo } = await import(pathToFileURL(join(raiz, 'backend', 'scripts', 'base-desarrollo.mjs')).href);
const pg = createRequire(join(raiz, 'backend', 'package.json'))('pg');
const m = (e) => (e ? String(e).replace(/^(.{1,2}).*(@.*)$/, '$1***$2') : '—');

const directa = readFileSync(join(raiz, 'backend', '.env'), 'utf8').match(/^DIRECT_URL=["']?([^"'\r\n]+)/m)?.[1];
if (!directa || new URL(directa).username !== `postgres.${PROYECTO}`) {
  console.error(`ABORTADO: DIRECT_URL no es la del proyecto ${PROYECTO}.`);
  process.exit(2);
}
const local = readFileSync(join(raiz, 'backend', '.env.postgres-local'), 'utf8').match(/^DEV_DATABASE_URL=(.*)$/m)?.[1]?.trim();
const sup = new pg.Client({ connectionString: directa, ssl: { rejectUnauthorized: false } });
const dev = new pg.Client({ connectionString: exigirBaseDesarrollo(process.env.DEV_DATABASE_URL || local) });
await sup.connect();
await dev.connect();
const filas = [];
const comprobar = (condicion, detalle, ok, ko) => { filas.push({ condicion, resultado: ok ? 'OK' : 'NO CUMPLE', detalle: (ok ? detalle : (ko ?? detalle)) ?? '—' }); return ok; };
let tablaMostrada = false;
try {
  await sup.query('begin transaction read only');
  const lu = (await dev.query(
    `select id::text, email, rol::text rol, estado::text estado, "authId" auth_id from usuarios where id::text = $1 or email = $1`, [usuarioArg])).rows[0];
  if (!comprobar('1a. El usuario local existe y está ACTIVO', undefined, !!lu && lu.estado === 'ACTIVO', lu ? `estado ${lu.estado}` : 'no existe')) throw new Error('usuario local no válido');
  const viejoVivo = lu.auth_id ? (await sup.query('select 1 from auth.users where id = $1::uuid', [lu.auth_id])).rowCount > 0 : false;
  const demo = /^d3e000/.test(lu.auth_id ?? '');
  const ok1 = comprobar('1b. Su identidad anterior ya NO existe en Supabase Auth', `UID anterior ${lu.auth_id ?? '—'}`, !!lu.auth_id && !demo && !viejoVivo, demo ? 'es una cuenta de demostración' : viejoVivo ? 'la identidad anterior sigue existiendo: no hace falta revincular' : 'el usuario no tiene identidad');
  const nu = (await sup.query(
    `select id::text, email, email_confirmed_at is not null confirmada, (banned_until is not null and banned_until > now()) bloqueada, deleted_at is not null eliminada, coalesce(is_anonymous, false) anonima from auth.users where id = $1::uuid`, [nuevoUid])).rows[0];
  const ok2 = comprobar('2. El UID nuevo existe, confirmado, sin bloqueo, no eliminado y no anónimo', `correo ${m(nu?.email)}`, !!nu && nu.confirmada && !nu.bloqueada && !nu.eliminada && !nu.anonima, !nu ? 'no existe en Supabase Auth' : `confirmada=${nu.confirmada} bloqueada=${nu.bloqueada} eliminada=${nu.eliminada} anónima=${nu.anonima}`);
  const ocupado = (await dev.query(`select id::text, email from usuarios where "authId" = $1 and id::text <> $2`, [nuevoUid, lu.id])).rows[0];
  const ok3 = comprobar('3. El UID nuevo no está vinculado a otro usuario local', undefined, !ocupado, ocupado ? `ya vinculado a ${m(ocupado.email)}` : undefined);
  const mismoCorreo = !!nu && (nu.email ?? '').toLowerCase() === lu.email;
  let ok4 = mismoCorreo;
  let detalle4 = mismoCorreo ? 'mismo correo' : `Supabase ${m(nu?.email)} ≠ local ${m(lu.email)}`;
  if (!mismoCorreo && nu) {
    const choque = (await dev.query(`select 1 from usuarios where email = $1 and id::text <> $2`, [(nu.email ?? '').toLowerCase(), lu.id])).rowCount > 0;
    ok4 = cambiarCorreo && !choque;
    detalle4 = !cambiarCorreo ? `${detalle4}: falta --cambiar-correo` : choque ? 'el correo nuevo ya lo usa otro usuario local' : `${detalle4}: se actualizará también el correo local`;
  }
  comprobar('4. El correo coincide (o se autoriza cambiarlo)', detalle4, ok4);
  const ok5 = comprobar('5. Conserva el rol sin otorgar poder nuevo sin autorización', `rol ${lu.rol} (no se modifica)`, lu.rol !== 'ADMINISTRADOR' || autorizaAdmin, `el usuario es ADMINISTRADOR: la identidad nueva heredará ese poder y hace falta --autorizo-administrador`);
  console.table(filas);
  tablaMostrada = true;
  const apto = ok1 && ok2 && ok3 && ok4 && ok5;
  if (!apto) throw new Error('alguna condición no se cumple: no se cambia nada.');
  if (!aplicar) {
    console.log(`SIMULACIÓN: se cambiaría el authId del usuario local ${lu.id} (${m(lu.email)}, ${lu.rol}) de ${lu.auth_id} a ${nuevoUid}${cambiarCorreo && !mismoCorreo ? ` y su correo a ${m(nu.email)}` : ''}. No se modificó nada; añada --confirmo para aplicar.`);
  } else {
    await dev.query('begin');
    const r = await dev.query(
      `update usuarios set "authId" = $1, ${cambiarCorreo && !mismoCorreo ? 'email = $4,' : ''} "actualizadoEn" = now() where id::text = $2 and "authId" = $3 returning id`,
      cambiarCorreo && !mismoCorreo ? [nuevoUid, lu.id, lu.auth_id, nu.email.toLowerCase()] : [nuevoUid, lu.id, lu.auth_id]);
    const despues = r.rowCount === 1 ? (await dev.query('select rol::text rol, "authId" a from usuarios where id::text = $1', [lu.id])).rows[0] : null;
    if (!despues || despues.a !== nuevoUid || despues.rol !== lu.rol) {
      await dev.query('rollback');
      throw new Error('el estado cambió durante la operación o no coincide: deshecho.');
    }
    await dev.query('commit');
    const carpeta = join(raiz, '..', 'respaldos-mercado', 'revinculaciones');
    mkdirSync(carpeta, { recursive: true });
    const registro = { fecha: new Date().toISOString(), usuarioLocalId: lu.id, rol: lu.rol, authIdAnterior: lu.auth_id, authIdNuevo: nuevoUid, correoAnterior: lu.email, correoCambiado: cambiarCorreo && !mismoCorreo, autorizoAdministrador: autorizaAdmin };
    writeFileSync(join(carpeta, `revinculacion-${registro.fecha.replace(/[:.]/g, '-')}.json`), JSON.stringify(registro, null, 2) + '\n');
    console.log(`REVINCULADO: usuario local ${lu.id} (${lu.rol}) ahora usa ${nuevoUid}. Rol sin cambios. Registro guardado en ${carpeta}.`);
  }
} catch (e) {
  if (filas.length && !tablaMostrada) console.table(filas);
  console.error(`ABORTADO: ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
} finally {
  await sup.query('rollback').catch(() => {});
  await sup.end();
  await dev.end();
}
