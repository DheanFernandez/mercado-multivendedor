import { defineConfig } from "@playwright/test";

/**
 * Prueba del carrusel de VISTA PREVIA (imágenes aportadas, autoría y licencia sin verificar) contra el servidor de
 * DESARROLLO ya iniciado (`npx next dev --port 3002` en frontend/): en producción esas imágenes nunca se muestran.
 * Una configuración por ancho: 1440, 768 y 390 px. No levanta API ni compila.
 *
 * Uso (desde frontend/): `npx playwright test -c playwright.preview.config.ts`
 * Otro origen: `PREVIEW_URL=http://localhost:3002`.
 */
const base = process.env.PREVIEW_URL ?? "http://localhost:3002";

export default defineConfig({
  testDir: "./e2e-real",
  testMatch: "escenarios-preview.spec.ts",
  workers: 1,
  timeout: 90_000,
  reporter: [["list"]],
  outputDir: "./test-results/preview",
  use: { baseURL: base, locale: "es-PE" },
  projects: [
    { name: "escritorio-1440", use: { viewport: { width: 1440, height: 900 } } },
    { name: "tablet-768", use: { viewport: { width: 768, height: 1024 } } },
    { name: "movil-390", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
});
