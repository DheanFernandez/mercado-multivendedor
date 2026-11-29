import { expect, test } from "@playwright/test";
import { AUTH_CLIENTE, AUTH_COMERCIANTE, iniciarSesion } from "./sesion";

/**
 * Capturas de revisión visual con datos reales en 5 anchos (no comparan píxeles). Solo con CAPTURAS=1:
 * `CAPTURAS=1 npx playwright test -c playwright.real.config.ts capturas`. Salida: test-results/real/capturas/.
 */
test.skip(!process.env.CAPTURAS, "Solo se ejecuta con CAPTURAS=1");

const ANCHOS = [1440, 1024, 768, 390, 360];
const API = "http://localhost:3120";

const pantallas: { nombre: string; ruta: string; sesion?: string; listo: string }[] = [
  { nombre: "inicio", ruta: "/", listo: "Palta fuerte" },
  { nombre: "catalogo", ruta: "/catalogo", listo: "Palta fuerte" },
  { nombre: "detalle", ruta: "/catalogo/d3e00005-0000-4000-8000-000000000001", sesion: AUTH_CLIENTE, listo: "Agregar al carrito" },
  { nombre: "carrito", ruta: "/carrito", sesion: AUTH_CLIENTE, listo: "Resumen" },
  { nombre: "panel-productos", ruta: "/panel/productos", sesion: AUTH_COMERCIANTE, listo: "disponibles" },
  { nombre: "panel-inventario", ruta: "/panel/productos/d3e00005-0000-4000-8000-000000000001", sesion: AUTH_COMERCIANTE, listo: "Últimos movimientos" },
  { nombre: "login", ruta: "/login", listo: "Iniciar sesión" },
];

for (const p of pantallas) {
  test(`capturas · ${p.nombre}`, async ({ browser, request }) => {
    for (const ancho of ANCHOS) {
      const contexto = await browser.newContext({ viewport: { width: ancho, height: ancho >= 1024 ? 900 : 844 }, reducedMotion: "reduce" });
      if (p.sesion) {
        const token = await iniciarSesion(contexto, p.sesion);
        if (p.nombre === "carrito") {
          const h = { Authorization: `Bearer ${token}` };
          await request.delete(`${API}/api/v1/carrito`, { headers: h });
          await request.post(`${API}/api/v1/carrito/items`, { headers: h, data: { productoId: "d3e00005-0000-4000-8000-000000000001", cantidad: 2 } });
          await request.post(`${API}/api/v1/carrito/items`, { headers: h, data: { productoId: "d3e00005-0000-4000-8000-000000000009", cantidad: 3 } });
        }
      }
      const page = await contexto.newPage();
      const errores: string[] = [];
      page.on("console", (m) => m.type() === "error" && errores.push(m.text()));
      await page.goto(p.ruta);
      await expect(page.getByText(p.listo).first()).toBeVisible();
      await page.waitForLoadState("networkidle");
      // Sin desbordamiento horizontal en ningún ancho.
      const desborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(desborde, `desbordamiento horizontal a ${ancho}px`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/real/capturas/${p.nombre}-${ancho}.png`, fullPage: true });
      expect(errores, `errores de consola a ${ancho}px`).toEqual([]);
      await contexto.close();
    }
    if (p.nombre === "carrito") {
      const token = (await import("./sesion")).firmarToken(AUTH_CLIENTE);
      await request.delete(`${API}/api/v1/carrito`, { headers: { Authorization: `Bearer ${token}` } });
    }
  });
}
