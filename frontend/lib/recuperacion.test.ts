import { describe, expect, it } from "vitest";
import { TEXTOS_ENLACE, clasificarError, errorSinCanje, leerParametros } from "@/lib/recuperacion";

describe("leerParametros (URL a la que redirige Supabase)", () => {
  it("flujo PKCE: ?code=…", () => {
    expect(leerParametros("?code=abc", "")).toEqual({ code: "abc", tokenHash: undefined, errorCode: undefined, hayError: false });
  });
  it("error del enlace (caso real): ?error=access_denied&error_code=otp_expired", () => {
    const p = leerParametros("?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired", "");
    expect(p).toMatchObject({ hayError: true, errorCode: "otp_expired", code: undefined });
  });
  it("el error también puede llegar en el fragmento (#)", () => {
    expect(leerParametros("", "#error=access_denied&error_code=otp_expired")).toMatchObject({ hayError: true, errorCode: "otp_expired" });
  });
  it("plantilla con token_hash: solo para recuperación", () => {
    expect(leerParametros("?token_hash=h&type=recovery", "").tokenHash).toBe("h");
    expect(leerParametros("?token_hash=h", "").tokenHash).toBe("h");
    expect(leerParametros("?token_hash=h&type=signup", "").tokenHash).toBeUndefined();
  });
  it("sin parámetros", () => {
    expect(leerParametros("", "")).toEqual({ code: undefined, tokenHash: undefined, errorCode: undefined, hayError: false });
  });
});

describe("clasificarError", () => {
  it("otp_expired (URL o error de verifyOtp) → enlace ya usado o caducado", () => {
    expect(clasificarError(null, "otp_expired")).toEqual({ motivo: "usado", codigo: "otp_expired" });
    expect(clasificarError({ code: "otp_expired" })).toEqual({ motivo: "usado", codigo: "otp_expired" });
  });
  it("código ya canjeado o vencido en el canje PKCE → usado", () => {
    expect(clasificarError({ code: "flow_state_not_found" }).motivo).toBe("usado");
    expect(clasificarError({ code: "flow_state_expired" }).motivo).toBe("usado");
  });
  it("falta o no coincide el verificador PKCE → otro navegador", () => {
    expect(clasificarError({ name: "AuthPKCECodeVerifierMissingError", message: "PKCE code verifier not found in storage." })).toEqual({
      motivo: "navegador",
      codigo: "AuthPKCECodeVerifierMissingError",
    });
    expect(clasificarError({ code: "bad_code_verifier" }).motivo).toBe("navegador");
    expect(clasificarError({ code: "validation_failed" }).motivo).toBe("navegador");
    expect(clasificarError({ message: "invalid code verifier" }).motivo).toBe("navegador");
  });
  it("cualquier otro error, o ninguno, → genérico con el nombre del error", () => {
    expect(clasificarError({ code: "unexpected_failure" })).toEqual({ motivo: "otro", codigo: "unexpected_failure" });
    expect(clasificarError(null)).toEqual({ motivo: "otro", codigo: "desconocido" });
  });
  it("código en la URL, sin error y sin sesión → el cliente ni intentó canjear: falta el verificador PKCE", () => {
    expect(errorSinCanje(null)).toEqual({ motivo: "navegador", codigo: "sin_verificador" });
    expect(errorSinCanje(undefined).motivo).toBe("navegador");
    expect(errorSinCanje({ code: "bad_code_verifier" })).toEqual({ motivo: "navegador", codigo: "bad_code_verifier" });
    expect(errorSinCanje({ code: "otp_expired" }).motivo).toBe("usado");
  });
  it("cada motivo tiene título y texto, y los textos no prometen lo que no se verificó", () => {
    for (const t of Object.values(TEXTOS_ENLACE)) expect(t.titulo.length + t.texto.length).toBeGreaterThan(20);
    expect(TEXTOS_ENLACE.navegador.texto).toMatch(/mismo navegador y perfil donde pidió el correo/);
    expect(TEXTOS_ENLACE.usado.texto).toMatch(/una sola vez/);
  });
});
