/**
 * «Ignored Build Step» de Vercel (ver vercel.json → ignoreCommand). Convención de Vercel: salir con 1 CONSTRUYE y salir
 * con 0 OMITE el despliegue. Evita desplegar cada push a una rama experimental:
 * - `main` (Production) y `develop` (Preview estable de integración): siempre.
 * - Cualquier rama con un pull request abierto (Preview para revisar el cambio): siempre.
 * - Una rama sin pull request: se omite (no consume builds ni publica nada).
 * Si falta información (p. ej. una variable de Vercel ausente) se CONSTRUYE: omitir por error ocultaría un despliegue.
 * Ni los Preview ni los Production comparten datos con desarrollo: la API y Supabase salen de las variables de cada
 * entorno de Vercel (ver ops/despliegue/flujo-cicd.md).
 */
import { pathToFileURL } from 'node:url';

export const RAMAS_SIEMPRE = ['main', 'develop'];

/** @returns {boolean} true si el despliegue debe construirse. */
export function debeConstruir(env) {
  if (env.VERCEL_ENV === 'production') return true;
  const rama = (env.VERCEL_GIT_COMMIT_REF ?? '').trim();
  if (rama === '') return true;
  if (RAMAS_SIEMPRE.includes(rama)) return true;
  if ((env.VERCEL_GIT_PULL_REQUEST_ID ?? '').trim() !== '') return true;
  return false;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const construir = debeConstruir(process.env);
  console.log(construir ? 'Se construye este despliegue.' : `Se omite el despliegue de «${process.env.VERCEL_GIT_COMMIT_REF}»: rama sin pull request.`);
  process.exit(construir ? 1 : 0);
}
