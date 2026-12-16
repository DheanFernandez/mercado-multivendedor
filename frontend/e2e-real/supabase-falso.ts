import { createHash, randomBytes, randomUUID } from "node:crypto";
import { type IncomingMessage, type ServerResponse, createServer } from "node:http";

/**
 * Supabase Auth FALSO, solo para pruebas locales: implementa el subconjunto de GoTrue que usa la recuperación de contraseña
 * y valida lo mismo que el real (desafío PKCE con SHA-256, enlace de un solo uso, códigos de error). No contacta Supabase ni
 * envía correos: la «bandeja de entrada» es `enlaces`. No guarda contraseñas (solo cuenta cuántas se cambiaron).
 */
export interface SupabaseFalso {
  /** Enlaces de los «correos» enviados, en orden (el último es el más reciente). */
  enlaces: string[];
  contadores: { solicitudes: number; canjesPkce: number; canjesPkceCorrectos: number; verifyOtp: number; verifyOtpCorrectos: number; contrasenas: number };
  /** Códigos de error devueltos por el servidor, en orden. */
  errores: string[];
  /** Enlace con `token_hash` (plantilla de correo personalizada) hacia la página indicada. */
  correoConTokenHash(email: string, paginaDestino: string): string;
  cerrar(): Promise<void>;
}

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const s256 = (v: string) => createHash("sha256").update(v).digest("base64url");
const cuerpo = async (req: IncomingMessage): Promise<Record<string, unknown>> => {
  const trozos: Buffer[] = [];
  for await (const t of req) trozos.push(t as Buffer);
  try {
    return JSON.parse(Buffer.concat(trozos).toString("utf8") || "{}");
  } catch {
    return {};
  }
};

export async function iniciarSupabaseFalso(puerto: number): Promise<SupabaseFalso> {
  const origen = `http://127.0.0.1:${puerto}`;
  const flujos = new Map<string, { email: string; challenge: string; redirectTo: string; usado: boolean }>();
  const codigos = new Map<string, { email: string; challenge: string }>();
  const hashes = new Map<string, { email: string; usado: boolean }>();
  const estado: SupabaseFalso = {
    enlaces: [],
    contadores: { solicitudes: 0, canjesPkce: 0, canjesPkceCorrectos: 0, verifyOtp: 0, verifyOtpCorrectos: 0, contrasenas: 0 },
    errores: [],
    correoConTokenHash(email, paginaDestino) {
      const hash = randomBytes(24).toString("hex");
      hashes.set(hash, { email, usado: false });
      const enlace = `${paginaDestino}?token_hash=${hash}&type=recovery`;
      estado.enlaces.push(enlace);
      return enlace;
    },
    cerrar: () => new Promise((ok) => servidor.close(() => ok())),
  };
  const sesion = (email: string) => {
    const ahora = Math.floor(Date.now() / 1000);
    const usuario = { id: "00000000-0000-4000-8000-0000000000aa", aud: "authenticated", role: "authenticated", email, email_confirmed_at: new Date().toISOString(), app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, identities: [], created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    const token = `${b64({ alg: "ES256", typ: "JWT" })}.${b64({ sub: usuario.id, email, aud: "authenticated", role: "authenticated", iat: ahora, exp: ahora + 3600, session_id: randomUUID(), aal: "aal1" })}.firma-falsa`;
    return { access_token: token, token_type: "bearer", expires_in: 3600, expires_at: ahora + 3600, refresh_token: randomBytes(8).toString("hex"), user: usuario };
  };
  const json = (res: ServerResponse, codigo: number, datos: unknown) => {
    res.writeHead(codigo, { "Content-Type": "application/json" });
    res.end(JSON.stringify(datos));
  };
  const error = (res: ServerResponse, status: number, error_code: string, msg: string) => {
    estado.errores.push(error_code);
    json(res, status, { code: status, error_code, msg });
  };

  const servidor = createServer(async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "authorization, apikey, content-type, x-client-info, x-supabase-api-version");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    if (req.method === "OPTIONS") return void res.writeHead(204).end();
    const url = new URL(req.url ?? "/", origen);
    const ruta = url.pathname;

    // Pedir el correo: guarda el desafío PKCE y «envía» el enlace.
    if (req.method === "POST" && ruta === "/auth/v1/recover") {
      const c = await cuerpo(req);
      if (typeof c.code_challenge !== "string" || !/s256/i.test(String(c.code_challenge_method))) return error(res, 400, "validation_failed", "code challenge requerido");
      const token = `pkce_${randomBytes(16).toString("hex")}`;
      const redirectTo = url.searchParams.get("redirect_to") ?? "";
      flujos.set(token, { email: String(c.email), challenge: c.code_challenge, redirectTo, usado: false });
      estado.contadores.solicitudes++;
      estado.enlaces.push(`${origen}/auth/v1/verify?token=${token}&type=recovery&redirect_to=${encodeURIComponent(redirectTo)}`);
      return json(res, 200, {});
    }
    // Clic en el enlace del correo: la PRIMERA vez emite el código y redirige; después, otp_expired (un solo uso).
    if (req.method === "GET" && ruta === "/auth/v1/verify") {
      const f = flujos.get(url.searchParams.get("token") ?? "");
      const destino = url.searchParams.get("redirect_to") ?? "";
      if (!f || f.usado) {
        estado.errores.push("otp_expired");
        return void res.writeHead(302, { Location: `${destino}?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired` }).end();
      }
      f.usado = true;
      const codigo = randomUUID();
      codigos.set(codigo, { email: f.email, challenge: f.challenge });
      return void res.writeHead(302, { Location: `${destino}?code=${codigo}` }).end();
    }
    // Canje del código PKCE por una sesión.
    if (req.method === "POST" && ruta === "/auth/v1/token" && url.searchParams.get("grant_type") === "pkce") {
      const c = await cuerpo(req);
      estado.contadores.canjesPkce++;
      if (!c.auth_code || !c.code_verifier) return error(res, 400, "validation_failed", "invalid request: both auth code and code verifier should be non-empty");
      const k = codigos.get(String(c.auth_code));
      if (!k) return error(res, 404, "flow_state_not_found", "invalid flow state, no valid flow state found");
      if (s256(String(c.code_verifier)) !== k.challenge) return error(res, 400, "bad_code_verifier", "code challenge does not match previously saved code verifier");
      codigos.delete(String(c.auth_code));
      estado.contadores.canjesPkceCorrectos++;
      return json(res, 200, sesion(k.email));
    }
    // verifyOtp con token_hash (plantilla de correo personalizada).
    if (req.method === "POST" && ruta === "/auth/v1/verify") {
      const c = await cuerpo(req);
      estado.contadores.verifyOtp++;
      const h = hashes.get(String(c.token_hash));
      if (!h || h.usado || c.type !== "recovery") return error(res, 403, "otp_expired", "Email link is invalid or has expired");
      h.usado = true;
      estado.contadores.verifyOtpCorrectos++;
      return json(res, 200, sesion(h.email));
    }
    if (ruta === "/auth/v1/user") {
      if (req.method === "PUT") {
        const c = await cuerpo(req);
        if (typeof c.password === "string" && c.password.length >= 8) estado.contadores.contrasenas++;
        return json(res, 200, sesion("usuario@prueba.local").user);
      }
      return json(res, 200, sesion("usuario@prueba.local").user);
    }
    if (ruta === "/auth/v1/logout") return void res.writeHead(204).end();
    return json(res, 404, { msg: "no implementado en el Supabase falso" });
  });
  await new Promise<void>((ok, fallo) => servidor.once("error", fallo).listen(puerto, "127.0.0.1", () => ok()));
  return estado;
}
