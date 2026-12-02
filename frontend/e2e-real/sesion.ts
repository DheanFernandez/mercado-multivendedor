import { createHmac } from "node:crypto";
import type { BrowserContext } from "@playwright/test";

/** Mismos valores que `ops/demo/demo-db.mjs` (api-local) y `backend/scripts/demo/datos-demo.mjs`. */
export const EMISOR_LOCAL = "http://127.0.0.1:54399";
export const AUTH_CLIENTE = "d3e000c1-0000-4000-8000-000000000001";
export const AUTH_COMERCIANTE = "d3e000c2-0000-4000-8000-000000000001";
/** Cuentas de `api-local` (backend/scripts/demo/datos-demo.mjs, CUENTAS_SESION_LOCAL); el trabajador opera en DEMO-A1. */
export const AUTH_ADMIN = "d3e000ca-0000-4000-8000-000000000001";
export const AUTH_TRABAJADOR = "d3e000cb-0000-4000-8000-000000000001";

const b64url = (x: string | Buffer) => Buffer.from(x).toString("base64url");

/** JWT HS256 como los de Supabase (sub, role, aud, iss, exp), firmado con el secreto efímero de la API de pruebas. */
export function firmarToken(sub: string, minutos = 60): string {
  const ahora = Math.floor(Date.now() / 1000);
  const cabecera = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const cuerpo = b64url(JSON.stringify({ sub, role: "authenticated", aud: "authenticated", iss: `${EMISOR_LOCAL}/auth/v1`, iat: ahora, exp: ahora + minutos * 60 }));
  const secreto = process.env.E2E_JWT_SECRET;
  if (!secreto) throw new Error("Falta E2E_JWT_SECRET (lo define playwright.real.config.ts).");
  const firma = createHmac("sha256", secreto).update(`${cabecera}.${cuerpo}`).digest("base64url");
  return `${cabecera}.${cuerpo}.${firma}`;
}

/**
 * Inicia sesión en el navegador como lo dejaría Supabase Auth: cookie `sb-<ref>-auth-token` con la sesión en base64url
 * (formato de @supabase/ssr). La API verifica la firma de verdad; no se simula ninguna respuesta.
 */
export async function iniciarSesion(contexto: BrowserContext, authId: string) {
  const token = firmarToken(authId);
  const ahora = Math.floor(Date.now() / 1000);
  const sesion = {
    access_token: token,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: ahora + 3600,
    refresh_token: "local-sin-refresco",
    user: { id: authId, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
  };
  await contexto.addCookies([{ name: "sb-127-auth-token", value: `base64-${b64url(JSON.stringify(sesion))}`, url: process.env.E2E_FRONT ?? "http://localhost:3220" }]);
  return token;
}
