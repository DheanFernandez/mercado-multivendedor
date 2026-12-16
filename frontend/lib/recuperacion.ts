/**
 * Recuperación de contraseña: lectura de la URL a la que Supabase redirige y clasificación de sus errores para explicar la
 * causa al usuario. Nada de esto guarda ni muestra el código, el token ni la contraseña: solo el NOMBRE del error.
 */

export type MotivoEnlace = "usado" | "navegador" | "sin-enlace" | "otro";

export interface ParametrosEnlace {
  /** Código PKCE (flujo por defecto: el enlace del correo pasa por Supabase y vuelve con `?code=`). */
  code?: string;
  /** Plantilla de correo personalizada: `?token_hash=…&type=recovery` (se confirma con `verifyOtp`). */
  tokenHash?: string;
  /** `error_code` de Supabase cuando el enlace no sirvió (p. ej. `otp_expired`). */
  errorCode?: string;
  hayError: boolean;
}

/** Lee los parámetros en la consulta (`?`) y en el fragmento (`#`): Supabase usa uno u otro según el flujo. */
export function leerParametros(search: string, hash: string): ParametrosEnlace {
  const p = new URLSearchParams(search);
  for (const [k, v] of new URLSearchParams(hash.replace(/^#/, ""))) if (!p.has(k)) p.set(k, v);
  const tokenHash = p.get("token_hash") ?? undefined;
  return {
    code: p.get("code") ?? undefined,
    // Solo el flujo de recuperación: otros tipos (signup, invite…) no se tratan aquí.
    tokenHash: tokenHash && (p.get("type") ?? "recovery") === "recovery" ? tokenHash : undefined,
    errorCode: p.get("error_code") ?? undefined,
    hayError: p.has("error") || p.has("error_code"),
  };
}

export interface ErrorEnlace {
  motivo: MotivoEnlace;
  /** Nombre del error (p. ej. `otp_expired`, `bad_code_verifier`); nunca un valor secreto. */
  codigo: string;
}

interface ErrorAuth {
  name?: string;
  code?: string;
  message?: string;
}

/**
 * Causa probable de que el enlace no sirviera:
 * - `usado`: el enlace es de UN solo uso y caduca (`otp_expired`) o el código ya se canjeó o expiró.
 * - `navegador`: PKCE exige abrir el enlace en el mismo navegador y perfil donde se pidió, y que sea el de la solicitud más
 *   reciente (cada solicitud reemplaza el verificador guardado): falta el verificador o no coincide.
 */
export function clasificarError(error: ErrorAuth | null | undefined, codigoEnUrl?: string): ErrorEnlace {
  const codigo = error?.code ?? codigoEnUrl ?? error?.name ?? "desconocido";
  if (["otp_expired", "flow_state_not_found", "flow_state_expired"].includes(codigo)) return { motivo: "usado", codigo };
  if (error?.name === "AuthPKCECodeVerifierMissingError" || ["bad_code_verifier", "validation_failed"].includes(codigo) || /code verifier/i.test(error?.message ?? "")) {
    return { motivo: "navegador", codigo };
  }
  return { motivo: "otro", codigo };
}

/**
 * Resultado de abrir un enlace con `?code=` que NO produjo sesión. El cliente de Supabase solo canjea el código si encuentra
 * en ESTE navegador el verificador PKCE guardado al pedir el correo; si no lo encuentra, ignora el código sin intentar nada
 * y sin devolver error. Por eso «sin error y sin sesión» significa «sin verificador» (otro navegador o perfil, o cookies
 * borradas); con error, se clasifica el error recibido.
 */
export function errorSinCanje(error: ErrorAuth | null | undefined): ErrorEnlace {
  return error ? clasificarError(error) : { motivo: "navegador", codigo: "sin_verificador" };
}

export const TEXTOS_ENLACE: Record<MotivoEnlace, { titulo: string; texto: string }> = {
  usado: {
    titulo: "Enlace ya usado o caducado",
    texto: "Cada enlace del correo sirve una sola vez y caduca. Pida uno nuevo y ábralo una sola vez, sin recargar la página ni repetir el clic.",
  },
  navegador: {
    titulo: "El enlace no coincide con este navegador",
    texto:
      "Abra el enlace en el mismo navegador y perfil donde pidió el correo, y use solo el del correo más reciente. Cada enlace sirve una sola vez: pida uno nuevo y ábralo en este navegador.",
  },
  "sin-enlace": {
    titulo: "Falta el enlace de recuperación",
    texto: "Esta página se abre desde el enlace del correo de recuperación. Pida el correo y siga el enlace.",
  },
  otro: {
    titulo: "No se pudo verificar el enlace",
    texto: "El enlace no es válido o no se pudo comprobar. Pida uno nuevo e inténtelo otra vez.",
  },
};
