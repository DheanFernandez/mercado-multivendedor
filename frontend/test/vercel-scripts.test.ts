import { describe, expect, it } from "vitest";
import { problemasEntornoVercel } from "../scripts/verificar-entorno-build.mjs";
import { debeConstruir } from "../scripts/vercel-ignorar-rama.mjs";

const jwt = (role: string) => `cabecera.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.firma`;
const VALIDO = {
  VERCEL: "1",
  VERCEL_ENV: "production",
  NEXT_PUBLIC_API_URL: "https://mercado-api.onrender.com",
  NEXT_PUBLIC_SUPABASE_URL: "https://abcdefgh.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_ejemplo",
};

describe("verificar-entorno-build (guarda del build en Vercel)", () => {
  it("no hace nada fuera de Vercel (builds locales y de CI)", () => {
    expect(problemasEntornoVercel({})).toEqual([]);
    expect(problemasEntornoVercel({ NEXT_PUBLIC_API_URL: "http://localhost:3000" })).toEqual([]);
  });

  it("acepta una configuración pública correcta", () => {
    expect(problemasEntornoVercel(VALIDO)).toEqual([]);
  });

  it("rechaza una API local, sin https o ausente (el frontend caería a localhost:3000)", () => {
    for (const api of ["http://localhost:3000", "https://127.0.0.1", "http://mercado-api.onrender.com", "", undefined]) {
      expect(problemasEntornoVercel({ ...VALIDO, NEXT_PUBLIC_API_URL: api })).toEqual([expect.stringContaining("NEXT_PUBLIC_API_URL")]);
    }
  });

  it("rechaza una URL de Supabase que no sea https pública", () => {
    expect(problemasEntornoVercel({ ...VALIDO, NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321" })).toEqual([expect.stringContaining("NEXT_PUBLIC_SUPABASE_URL")]);
  });

  it("rechaza una clave de SERVICIO como clave pública (llegaría al navegador)", () => {
    expect(problemasEntornoVercel({ ...VALIDO, NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_secret_ejemplo" })).toEqual([expect.stringContaining("SERVICIO")]);
    expect(problemasEntornoVercel({ ...VALIDO, NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt("service_role") })).toEqual([expect.stringContaining("SERVICIO")]);
    expect(problemasEntornoVercel({ ...VALIDO, NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt("anon") })).toEqual([]);
    expect(problemasEntornoVercel({ ...VALIDO, NEXT_PUBLIC_SUPABASE_ANON_KEY: "" })).toEqual([expect.stringContaining("vacía")]);
  });

  it("rechaza secretos del servidor definidos en Vercel", () => {
    for (const nombre of ["SUPABASE_SERVICE_ROLE_KEY", "DATABASE_URL", "DIRECT_URL", "MERCADOPAGO_ACCESS_TOKEN", "MERCADOPAGO_WEBHOOK_SECRET"]) {
      expect(problemasEntornoVercel({ ...VALIDO, [nombre]: "x" })).toEqual([expect.stringContaining(nombre)]);
    }
  });

  it("rechaza variables NEXT_PUBLIC_ con nombre de secreto", () => {
    expect(problemasEntornoVercel({ ...VALIDO, NEXT_PUBLIC_MERCADOPAGO_ACCESS_TOKEN: "x" })).toEqual([expect.stringContaining("NEXT_PUBLIC_MERCADOPAGO_ACCESS_TOKEN")]);
    expect(problemasEntornoVercel({ ...VALIDO, NEXT_PUBLIC_SUPABASE_SERVICE_ROLE: "x" })).toEqual([expect.stringContaining("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE")]);
  });

  it("no cuenta como problema una variable secreta vacía", () => {
    expect(problemasEntornoVercel({ ...VALIDO, DATABASE_URL: "  " })).toEqual([]);
  });
});

describe("vercel-ignorar-rama (Ignored Build Step)", () => {
  it("construye main y develop, y todo Production", () => {
    expect(debeConstruir({ VERCEL_GIT_COMMIT_REF: "main" })).toBe(true);
    expect(debeConstruir({ VERCEL_GIT_COMMIT_REF: "develop" })).toBe(true);
    expect(debeConstruir({ VERCEL_ENV: "production", VERCEL_GIT_COMMIT_REF: "feat/x" })).toBe(true);
  });

  it("construye una rama con pull request abierto", () => {
    expect(debeConstruir({ VERCEL_GIT_COMMIT_REF: "feat/mvp-tienda", VERCEL_GIT_PULL_REQUEST_ID: "42" })).toBe(true);
  });

  it("omite una rama experimental sin pull request", () => {
    expect(debeConstruir({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "feat/mvp-tienda", VERCEL_GIT_PULL_REQUEST_ID: "" })).toBe(false);
    expect(debeConstruir({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "experimento" })).toBe(false);
  });

  it("ante información incompleta construye (omitir por error ocultaría un despliegue)", () => {
    expect(debeConstruir({})).toBe(true);
  });
});
