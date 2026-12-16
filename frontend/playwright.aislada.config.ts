import { randomBytes } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

/**
 * Recorrido de INVENTARIO POR UNIDAD con la API y PostgreSQL REALES sobre la base AISLADA `mercado_test` (datos mínimos propios),
 * en escritorio y móvil. No usa `mercado_dev`: esa base puede contener productos, usuarios y pedidos reales del comerciante, y estas
 * pruebas crean pedidos y movimientos. API: `ops/demo/api-aislada.mjs`. Frontend: compilación de producción en otro puerto.
 *
 * Uso (desde frontend/, con `npm run build` hecho en backend/): `npx playwright test -c playwright.aislada.config.ts`
 */
const PUERTO_API = 3121;
const PUERTO_FRONTEND = 3221;
const EMISOR_LOCAL = "http://127.0.0.1:54399";
process.env.E2E_JWT_SECRET ??= randomBytes(32).toString("base64url");
process.env.E2E_API = `http://localhost:${PUERTO_API}`;
process.env.E2E_FRONT = `http://localhost:${PUERTO_FRONTEND}`;

export default defineConfig({
  testDir: "./e2e-real",
  testMatch: ["inventario-kilos.spec.ts", "ofertas.spec.ts"],
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  outputDir: "./test-results/aislada",
  timeout: 60_000,
  use: { baseURL: `http://localhost:${PUERTO_FRONTEND}`, trace: "retain-on-failure", locale: "es-PE" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "movil", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      command: `node ../ops/demo/api-aislada.mjs --puerto ${PUERTO_API} --frontend http://localhost:${PUERTO_FRONTEND}`,
      cwd: "../backend",
      url: `http://127.0.0.1:${PUERTO_API}/api/v1/categorias`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { E2E_JWT_SECRET: process.env.E2E_JWT_SECRET },
    },
    {
      command: `npx next build && npx next start --port ${PUERTO_FRONTEND}`,
      url: `http://localhost:${PUERTO_FRONTEND}/catalogo`,
      reuseExistingServer: false,
      timeout: 400_000,
      env: {
        NEXT_PUBLIC_API_URL: `http://localhost:${PUERTO_API}`,
        NEXT_PUBLIC_SUPABASE_URL: EMISOR_LOCAL,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "clave-publica-local-de-pruebas",
      },
    },
  ],
});
