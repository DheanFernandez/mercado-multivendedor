import { expect, test } from "@playwright/test";
import { AUTH_ADMIN, AUTH_CLIENTE, AUTH_COMERCIANTE, AUTH_TRABAJADOR, iniciarSesion } from "./sesion";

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
  { nombre: "login-vender", ruta: "/login?modo=vender", listo: "Entrar a mi puesto" },
  { nombre: "registro-vender", ruta: "/registro?modo=vender", listo: "Vender en el mercado" },
  { nombre: "panel-comerciante", ruta: "/panel", sesion: AUTH_COMERCIANTE, listo: "Sus puestos" },
  { nombre: "panel-trabajador", ruta: "/panel", sesion: AUTH_TRABAJADOR, listo: "Puestos asignados" },
  { nombre: "inventario-trabajador", ruta: "/panel/inventario", sesion: AUTH_TRABAJADOR, listo: "Palta fuerte" },
  { nombre: "panel-admin", ruta: "/panel", sesion: AUTH_ADMIN, listo: "Puestos y trabajadores" },
  { nombre: "admin-puestos", ruta: "/panel/puestos", sesion: AUTH_ADMIN, listo: "DEMO-A1" },
  { nombre: "admin-comerciantes", ruta: "/panel/comerciantes", sesion: AUTH_ADMIN, listo: "Dar de alta a un comerciante con cuenta" },
  { nombre: "checkout", ruta: "/checkout", sesion: AUTH_CLIENTE, listo: "Confirmar pedido" },
  { nombre: "mis-pedidos", ruta: "/pedidos", sesion: AUTH_CLIENTE, listo: "Muestre el código del pedido en cada puesto" },
  { nombre: "panel-pedidos", ruta: "/panel/pedidos", sesion: AUTH_COMERCIANTE, listo: "Pedidos del puesto" },
  // Ruta real del pedido: se crea antes de capturar y se cancela al terminar (libera la reserva).
  { nombre: "pedido", ruta: "/pedidos/:id?nuevo=1", sesion: AUTH_CLIENTE, listo: "Muestre este código en cada puesto" },
];

for (const p of pantallas) {
  test(`capturas · ${p.nombre}`, async ({ browser, request }) => {
    let ruta = p.ruta;
    let pedidoId: string | undefined;
    if (p.nombre === "pedido" || p.nombre === "panel-pedidos") {
      const h = { Authorization: `Bearer ${(await import("./sesion")).firmarToken(AUTH_CLIENTE)}` };
      await request.delete(`${API}/api/v1/carrito`, { headers: h });
      await request.post(`${API}/api/v1/carrito/items`, { headers: h, data: { productoId: "d3e00005-0000-4000-8000-000000000001", cantidad: 2 } });
      await request.post(`${API}/api/v1/carrito/items`, { headers: h, data: { productoId: "d3e00005-0000-4000-8000-000000000009", cantidad: 1 } });
      pedidoId = (await (await request.post(`${API}/api/v1/pedidos`, { headers: h, data: { claveIdempotencia: `captura:${Date.now()}` } })).json()).id;
      ruta = p.ruta.replace(":id", pedidoId!);
    }
    for (const ancho of ANCHOS) {
      const contexto = await browser.newContext({ viewport: { width: ancho, height: ancho >= 1024 ? 900 : 844 }, reducedMotion: "reduce" });
      if (p.sesion) {
        const token = await iniciarSesion(contexto, p.sesion);
        if (p.nombre === "carrito" || p.nombre === "checkout") {
          const h = { Authorization: `Bearer ${token}` };
          await request.delete(`${API}/api/v1/carrito`, { headers: h });
          await request.post(`${API}/api/v1/carrito/items`, { headers: h, data: { productoId: "d3e00005-0000-4000-8000-000000000001", cantidad: 2 } });
          await request.post(`${API}/api/v1/carrito/items`, { headers: h, data: { productoId: "d3e00005-0000-4000-8000-000000000009", cantidad: 3 } });
        }
      }
      const page = await contexto.newPage();
      const errores: string[] = [];
      page.on("console", (m) => m.type() === "error" && errores.push(m.text()));
      await page.goto(ruta);
      await expect(page.getByText(p.listo).first()).toBeVisible();
      await page.waitForLoadState("networkidle");
      // Sin desbordamiento horizontal en ningún ancho.
      const desborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(desborde, `desbordamiento horizontal a ${ancho}px`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/real/capturas/${p.nombre}-${ancho}.png`, fullPage: true });
      expect(errores, `errores de consola a ${ancho}px`).toEqual([]);
      await contexto.close();
    }
    if (pedidoId) {
      const h = { Authorization: `Bearer ${(await import("./sesion")).firmarToken(AUTH_CLIENTE)}` };
      await request.post(`${API}/api/v1/pedidos/${pedidoId}/cancelacion`, { headers: h });
    }
    if (p.nombre === "carrito" || p.nombre === "checkout") {
      const token = (await import("./sesion")).firmarToken(AUTH_CLIENTE);
      await request.delete(`${API}/api/v1/carrito`, { headers: { Authorization: `Bearer ${token}` } });
    }
  });
}
