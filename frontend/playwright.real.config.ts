import { randomBytes } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

/**
 * Recorridos COMPLETOS con la API y la base reales (sin red simulada): cliente, comerciante, visitante y permisos.
 *
 * - API: `ops/demo/demo-db.mjs api-local` sobre `mercado_dev` (guarda: solo 127.0.0.1:55434/mercado_dev), con un emisor
 *   de tokens LOCAL. No contacta Supabase ni crea cuentas. Requiere DEV_DATABASE_URL (backend/.env.postgres-local) y el
 *   seed (`npm run db:dev:seed` en backend/).
 * - Frontend: compilación de producción en el puerto 3220, apuntando a esa API y a ese emisor.
 * - Las sesiones se firman en la prueba con el mismo secreto efímero (E2E_JWT_SECRET, generado aquí si no se define).
 *
 * Uso (desde frontend/): `npx playwright test -c playwright.real.config.ts`
 */
export const PUERTO_FRONTEND = 3220;
export const PUERTO_API = 3120;
export const EMISOR_LOCAL = "http://127.0.0.1:54399";
process.env.E2E_JWT_SECRET ??= randomBytes(32).toString("base64url");

export default defineConfig({
  testDir: "./e2e-real",
  // La vista previa del carrusel (imágenes sin licencia verificada) solo existe en desarrollo: tiene su propia configuración.
  testIgnore: ["escenarios-preview.spec.ts", "inventario-kilos.spec.ts", "ofertas.spec.ts"], // este último tiene su propia configuración y base aislada (playwright.aislada.config.ts)
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  outputDir: "./test-results/real",
  timeout: 60_000,
  use: { baseURL: `http://localhost:${PUERTO_FRONTEND}`, trace: "retain-on-failure", locale: "es-PE" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: [
    {
      command: `node ../ops/demo/demo-db.mjs api-local --puerto ${PUERTO_API} --frontend http://localhost:${PUERTO_FRONTEND}`,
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
