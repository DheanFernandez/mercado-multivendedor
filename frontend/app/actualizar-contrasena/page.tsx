"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Boton, Campo, Enlace, Mensaje, Pagina } from "@/components/auth/ui";
import { type ErrorEnlace, type ParametrosEnlace, TEXTOS_ENLACE, clasificarError, errorSinCanje, leerParametros } from "@/lib/recuperacion";
import { mensajeDeError, supabase } from "@/lib/supabase";

type Vista =
  | { tipo: "cargando" }
  /** Enlace con `token_hash` (plantilla personalizada): no se consume hasta que la persona pulsa «Continuar». */
  | { tipo: "confirmar"; tokenHash: string }
  | { tipo: "lista" }
  | { tipo: "invalida"; motivo: ErrorEnlace["motivo"]; codigo?: string };

/** Tiempo máximo esperando a Supabase (red lenta) antes de dar el enlace por no comprobable. */
const ESPERA_MAXIMA_MS = 15_000;
const quitarParametrosDeLaUrl = () => window.history.replaceState(null, "", window.location.pathname);

/**
 * Destino del enlace de recuperación. Dos formas de llegar:
 * - `?code=…` (flujo PKCE por defecto): el cliente de Supabase canjea el código él solo, UNA vez; esta página espera su
 *   resultado real (`initialize()`) en lugar de adivinarlo por tiempo y, si falla, explica la causa.
 * - `?token_hash=…&type=recovery` (plantilla de correo personalizada): se confirma con `verifyOtp` al pulsar «Continuar»,
 *   así ni un escáner de correo ni una recarga consumen el enlace, y no depende del navegador donde se pidió.
 * `?error=…&error_code=otp_expired` lo añade Supabase cuando el enlace ya se usó o caducó.
 */
export default function ActualizarContrasena() {
  const router = useRouter();
  const [vista, setVista] = useState<Vista>({ tipo: "cargando" });
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  // Cuenta cuya contraseña se va a cambiar: si en este navegador había otra sesión abierta, el usuario lo ve antes de guardar.
  const [cuenta, setCuenta] = useState<string | null>(null);
  const confirmando = useRef(false);
  // Los parámetros de la URL se leen UNA sola vez: en desarrollo React repite el efecto (Strict Mode) y la primera ejecución ya
  // pudo limpiar la URL; sin esto, la segunda ejecución vería «sin enlace».
  const parametros = useRef<ParametrosEnlace | null>(null);

  useEffect(() => {
    let vigente = true;
    const cliente = supabase();
    parametros.current ??= leerParametros(window.location.search, window.location.hash);
    const p = parametros.current;
    const modo = p.hayError ? "error" : p.tokenHash ? "token" : p.code ? "codigo" : "ninguno";
    const abrir = (email?: string | null) => {
      if (!vigente) return;
      setCuenta(email ?? null);
      setVista({ tipo: "lista" });
    };

    // Con código (o sin enlace) el evento llega al terminar el canje o es la sesión ya abierta; con error o token_hash no.
    const { data } = cliente.auth.onAuthStateChange((evento, s) => {
      if ((modo === "codigo" || modo === "ninguno") && s && (evento === "PASSWORD_RECOVERY" || evento === "SIGNED_IN" || evento === "INITIAL_SESSION")) abrir(s.user.email);
    });

    void (async () => {
      if (modo === "error") {
        if (!vigente) return;
        quitarParametrosDeLaUrl();
        return setVista({ tipo: "invalida", ...clasificarError(null, p.errorCode) });
      }
      if (modo === "token") return vigente ? setVista({ tipo: "confirmar", tokenHash: p.tokenHash! }) : undefined;

      // `initialize()` devuelve el resultado del canje automático que ya está en curso (no lo repite).
      const resultado = await Promise.race([cliente.auth.initialize(), new Promise<"tiempo">((ok) => setTimeout(() => ok("tiempo"), ESPERA_MAXIMA_MS))]);
      if (!vigente) return;
      const { data: s } = await cliente.auth.getSession();
      if (!vigente) return;
      if (modo === "codigo") quitarParametrosDeLaUrl(); // el código no debe quedar en la barra de direcciones ni en el historial
      if (s.session) return abrir(s.session.user.email);
      if (modo === "ninguno") return setVista({ tipo: "invalida", motivo: "sin-enlace" });
      setVista({ tipo: "invalida", ...(resultado === "tiempo" ? { motivo: "otro" as const, codigo: "tiempo_agotado" } : errorSinCanje(resultado.error)) });
    })();

    return () => {
      vigente = false;
      data.subscription.unsubscribe();
    };
  }, []);

  async function confirmar(tokenHash: string) {
    if (confirmando.current) return; // un doble clic no gasta el enlace dos veces
    confirmando.current = true;
    setCargando(true);
    const { data, error: e } = await supabase().auth.verifyOtp({ token_hash: tokenHash, type: "recovery" });
    quitarParametrosDeLaUrl();
    if (e || !data.session) setVista({ tipo: "invalida", ...clasificarError(e) });
    else {
      setCuenta(data.session.user.email ?? null);
      setVista({ tipo: "lista" });
    }
    setCargando(false);
  }

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const nueva = String(d.get("contrasena"));
    if (nueva.length < 8) return setError("La contraseña debe tener al menos 8 caracteres.");
    if (nueva !== String(d.get("confirmar"))) return setError("Las contraseñas no coinciden.");
    setCargando(true);
    setError(null);
    try {
      const { error: err } = await supabase().auth.updateUser({ password: nueva });
      if (err) setError(mensajeDeError(err));
      else router.replace("/cuenta");
    } catch {
      setError("No se pudo completar la operación. Inténtelo de nuevo.");
    } finally {
      setCargando(false);
    }
  }

  if (vista.tipo === "invalida") {
    const t = TEXTOS_ENLACE[vista.motivo];
    return (
      <Pagina titulo={t.titulo} pie={<Enlace href="/recuperar-contrasena">{vista.motivo === "sin-enlace" ? "Pedir un enlace de recuperación" : "Solicitar un enlace nuevo"}</Enlace>}>
        <Mensaje tipo="error">{t.texto}</Mensaje>
        {vista.codigo && <p className="text-xs text-tinta-suave">Código técnico: {vista.codigo}</p>}
      </Pagina>
    );
  }
  if (vista.tipo === "confirmar") {
    return (
      <Pagina titulo="Restablecer contraseña" pie={<Enlace href="/login">Volver a iniciar sesión</Enlace>}>
        <p className="mb-5 text-sm text-tinta-media">Pulse «Continuar» para elegir su contraseña nueva. Este enlace sirve una sola vez.</p>
        <Boton type="button" cargando={cargando} onClick={() => void confirmar(vista.tokenHash)}>
          Continuar
        </Boton>
      </Pagina>
    );
  }
  return (
    <Pagina titulo="Nueva contraseña">
      {vista.tipo === "cargando" ? (
        <p className="text-sm text-tinta-media">Verificando enlace…</p>
      ) : (
        <form onSubmit={enviar} noValidate>
          {error && <Mensaje tipo="error">{error}</Mensaje>}
          {cuenta && (
            <p className="mb-4 text-sm text-tinta-media">
              Cambiará la contraseña de <strong className="font-semibold text-tinta">{cuenta}</strong>. Si no es su cuenta, no continúe y cierre la sesión.
            </p>
          )}
          <Campo etiqueta="Nueva contraseña (mínimo 8 caracteres)" name="contrasena" type="password" autoComplete="new-password" required minLength={8} maxLength={72} />
          <Campo etiqueta="Confirmar contraseña" name="confirmar" type="password" autoComplete="new-password" required />
          <Boton type="submit" cargando={cargando}>Guardar contraseña</Boton>
        </form>
      )}
    </Pagina>
  );
}
