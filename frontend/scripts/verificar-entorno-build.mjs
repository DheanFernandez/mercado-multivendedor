/**
 * Guarda del build en Vercel (ops/despliegue/flujo-cicd.md). Se ejecuta ANTES de `next build` (ver vercel.json) y lo
 * detiene si la configuración publicaría algo inseguro o dejaría el sitio apuntando a un sitio equivocado:
 * - Todo lo que empieza con NEXT_PUBLIC_ llega al navegador, así que ahí solo pueden ir valores públicos: se rechaza una
 *   clave de servicio de Supabase en NEXT_PUBLIC_SUPABASE_ANON_KEY y cualquier NEXT_PUBLIC_* con nombre de secreto.
 * - Los secretos del servidor (base de datos, clave de servicio, Mercado Pago) NO deben existir en Vercel: el frontend no
 *   los usa y, si existieran, un cambio de código podría exponerlos.
 * - La API y Supabase deben ser URL https públicas: sin esto, `lib/api.ts` caería a http://localhost:3000.
 * Fuera de Vercel (VERCEL distinto de «1») no hace nada, para no estorbar los builds locales ni los de CI.
 */
import { pathToFileURL } from 'node:url';

/** Secretos del servidor que no deben estar definidos en el proyecto de Vercel. */
export const SECRETOS_DEL_SERVIDOR = [
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_JWT_SECRET',
  'DATABASE_URL',
  'DIRECT_URL',
  'MERCADOPAGO_ACCESS_TOKEN',
  'MERCADOPAGO_WEBHOOK_SECRET',
  'MP_ACCESS_TOKEN',
  'MP_WEBHOOK_SECRET',
];

const HOSTS_LOCALES = ['localhost', '127.0.0.1', '[::1]', '0.0.0.0'];

function urlHttpsPublica(valor) {
  try {
    const u = new URL(valor ?? '');
    return u.protocol === 'https:' && !HOSTS_LOCALES.includes(u.hostname) ? u : null;
  } catch {
    return null;
  }
}

/** Rol declarado en un JWT (las claves «legacy» de Supabase lo son); null si no es un JWT legible. */
function rolDelJwt(clave) {
  const partes = clave.split('.');
  if (partes.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(partes[1], 'base64url').toString('utf8')).role ?? null;
  } catch {
    return null;
  }
}

/** @returns {string[]} problemas encontrados (vacío si todo está bien o si no es un build de Vercel). */
export function problemasEntornoVercel(env) {
  if (env.VERCEL !== '1') return [];
  const problemas = [];
  if (!urlHttpsPublica(env.NEXT_PUBLIC_API_URL)) problemas.push('NEXT_PUBLIC_API_URL debe ser la URL https pública de la API de Render (no localhost ni vacía).');
  if (!urlHttpsPublica(env.NEXT_PUBLIC_SUPABASE_URL)) problemas.push('NEXT_PUBLIC_SUPABASE_URL debe ser la URL https del proyecto de Supabase.');
  const anon = (env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '').trim();
  if (anon === '') problemas.push('NEXT_PUBLIC_SUPABASE_ANON_KEY está vacía: use la clave PUBLICABLE (sb_publishable_…).');
  else if (/^sb_secret_/.test(anon) || rolDelJwt(anon) === 'service_role') problemas.push('NEXT_PUBLIC_SUPABASE_ANON_KEY es una clave de SERVICIO: llegaría al navegador. Use la clave publicable.');
  for (const nombre of SECRETOS_DEL_SERVIDOR) {
    if ((env[nombre] ?? '').trim() !== '') problemas.push(`${nombre} no debe definirse en Vercel: es un secreto del servidor y el frontend no lo necesita.`);
  }
  for (const nombre of Object.keys(env)) {
    if (/^NEXT_PUBLIC_.*(SECRET|SERVICE_ROLE|PRIVATE|ACCESS_TOKEN|PASSWORD|WEBHOOK)/i.test(nombre)) problemas.push(`${nombre} llegaría al navegador: un nombre con «secreto» no puede llevar prefijo NEXT_PUBLIC_.`);
  }
  return problemas;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const problemas = problemasEntornoVercel(process.env);
  if (problemas.length > 0) {
    console.error(['Entorno de build de Vercel inválido:', ...problemas.map((p) => `- ${p}`)].join('\n'));
    process.exit(1);
  }
  console.log(process.env.VERCEL === '1' ? `Entorno de Vercel (${process.env.VERCEL_ENV ?? '?'}) verificado.` : 'Build fuera de Vercel: sin comprobaciones de entorno.');
}
