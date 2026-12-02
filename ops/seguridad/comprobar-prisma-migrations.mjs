#!/usr/bin/env node
/**
 * Comprueba por la Data API (PostgREST) de Supabase si `public._prisma_migrations` es accesible con la clave PÚBLICA.
 *
 *   node ops/seguridad/comprobar-prisma-migrations.mjs antes     # solo lectura: espera 200 (estado expuesto actual)
 *   node ops/seguridad/comprobar-prisma-migrations.mjs despues   # espera rechazo en lectura y escritura
 *
 * Lee NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY de frontend/.env.local (o del entorno) y nunca los
 * imprime. `TOKEN_AUTENTICADO` (opcional, solo en el entorno) añade la prueba con el rol `authenticated`: es el
 * access_token de una sesión propia; no se guarda ni se muestra.
 *
 * Las escrituras de `despues` filtran por un nombre de migración inexistente: aunque el permiso siguiera concedido,
 * no modificarían ninguna fila.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const modo = process.argv[2];
if (!['antes', 'despues'].includes(modo)) {
  console.error('Uso: comprobar-prisma-migrations.mjs <antes|despues>');
  process.exit(2);
}
const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const archivo = join(raiz, 'frontend', '.env.local');
const leer = (k) => process.env[k] ?? (existsSync(archivo) ? readFileSync(archivo, 'utf8').match(new RegExp(`^${k}=["']?([^"'\\r\\n]+)`, 'm'))?.[1] : undefined);
const base = leer('NEXT_PUBLIC_SUPABASE_URL');
const anon = leer('NEXT_PUBLIC_SUPABASE_ANON_KEY');
if (!base || !anon || !/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(base)) {
  console.error('Faltan NEXT_PUBLIC_SUPABASE_URL (https://<ref>.supabase.co) o NEXT_PUBLIC_SUPABASE_ANON_KEY.');
  process.exit(2);
}
const rest = `${base.replace(/\/$/, '')}/rest/v1/_prisma_migrations`;
const NO_EXISTE = 'migration_name=eq.__comprobacion_inexistente__';

async function pedir(metodo, ruta, token) {
  const r = await fetch(`${rest}${ruta}`, {
    method: metodo,
    headers: { apikey: anon, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: metodo === 'PATCH' ? JSON.stringify({ logs: null }) : undefined,
  });
  let codigo = '';
  try { codigo = (await r.json())?.code ?? ''; } catch { /* sin cuerpo */ }
  return { status: r.status, codigo };
}

const roles = [['anon', anon]];
if (process.env.TOKEN_AUTENTICADO) roles.push(['authenticated', process.env.TOKEN_AUTENTICADO]);
const filas = [];
let fallos = 0;
for (const [rol, token] of roles) {
  const pruebas = modo === 'antes'
    ? [['GET', '?select=migration_name&limit=1']]
    : [['GET', '?select=migration_name&limit=1'], ['PATCH', `?${NO_EXISTE}`], ['DELETE', `?${NO_EXISTE}`]];
  for (const [metodo, ruta] of pruebas) {
    const r = await pedir(metodo, ruta, token);
    const denegado = r.status === 401 || r.status === 403 || r.codigo === '42501';
    const esperado = modo === 'antes' ? r.status === 200 : denegado;
    if (!esperado) fallos++;
    filas.push({ rol, operacion: metodo, http: r.status, codigo: r.codigo || '—', resultado: modo === 'antes' ? (r.status === 200 ? 'EXPUESTA (esperado antes)' : 'no expuesta') : denegado ? 'DENEGADO (correcto)' : 'PERMITIDO (revisar)' });
  }
}
console.table(filas);
if (!process.env.TOKEN_AUTENTICADO) console.log('Sin TOKEN_AUTENTICADO: el rol authenticated se comprueba solo por SQL (has_table_privilege).');
process.exitCode = fallos ? 1 : 0;
