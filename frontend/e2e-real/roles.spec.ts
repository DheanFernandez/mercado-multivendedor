import { expect, test } from "@playwright/test";
import { AUTH_ADMIN, AUTH_CLIENTE, AUTH_TRABAJADOR, firmarToken, iniciarSesion } from "./sesion";

/**
 * Roles y acceso comprador/vendedor con la API y la base REALES (`mercado_dev`). El trabajador local está asignado al
 * puesto DEMO-A1 (Frutería La Cosecha, donde está «Palta fuerte»); la «Papa» es de otro puesto. Cada prueba deja los
 * datos como los encontró.
 */
const API = "http://localhost:3120";
const auth = (sub: string) => ({ Authorization: `Bearer ${firmarToken(sub)}` });

async function productoDelCatalogo(request: import("@playwright/test").APIRequestContext, q: string) {
  const r = await (await request.get(`${API}/api/v1/catalogo/productos?q=${encodeURIComponent(q)}`)).json();
  return r.datos[0] as { id: string; puesto: { id: string; codigo: string } };
}

test.describe("acceso comprador/vendedor", () => {
  test("la elección se hace con radios accesibles, cambia la ayuda y queda en la URL", async ({ page }) => {
    await page.goto("/login");
    const comprar = page.getByRole("radio", { name: "Quiero comprar" });
    const vender = page.getByRole("radio", { name: "Quiero vender" });
    await expect(comprar).toBeChecked();
    await expect(page.getByRole("button", { name: "Entrar" })).toBeVisible();
    // Teclado: la flecha mueve la selección dentro del grupo.
    await comprar.focus();
    await page.keyboard.press("ArrowRight");
    await expect(vender).toBeChecked();
    await expect(page).toHaveURL(/\/login\?modo=vender$/);
    await expect(page.getByText("El acceso lo habilita la administración del mercado.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Entrar a mi puesto" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Vea cómo vender en el mercado" })).toHaveAttribute("href", "/registro?modo=vender");
  });

  test("«Quiero vender» en el registro explica el alta y no ofrece un autorregistro comercial", async ({ page }) => {
    await page.goto("/registro?modo=vender");
    await expect(page.getByRole("heading", { level: 1, name: "Vender en el mercado" })).toBeVisible();
    await expect(page.getByRole("listitem")).toHaveCount(4);
    await expect(page.getByLabel("Contraseña (mínimo 8 caracteres)")).toHaveCount(0);
    await page.getByRole("link", { name: "Crear mi cuenta" }).click();
    await expect(page.getByRole("radio", { name: "Quiero comprar" })).toBeChecked();
    await expect(page.getByLabel("Contraseña (mínimo 8 caracteres)")).toBeVisible();
  });

  test("el autorregistro ignora cualquier rol enviado (el backend crea solo clientes)", async ({ request }) => {
    // Sin claves de Supabase en la API de pruebas, el registro no crea cuentas: debe fallar de forma controlada y nunca con 2xx.
    const r = await request.post(`${API}/api/v1/auth/registro`, {
      data: { email: "rol.forzado@demo.mercado.test", contrasena: "contrasena-segura-1", nombres: "A", apellidos: "B", rol: "ADMINISTRADOR" },
    });
    expect(r.status()).toBe(503);
  });

  test("un cliente no recibe permisos comerciales: panel, puestos e inventario responden 403", async ({ page, context, request }) => {
    await iniciarSesion(context, AUTH_CLIENTE);
    await page.goto("/panel");
    await expect(page.getByRole("heading", { name: "Acceso restringido" })).toBeVisible();
    for (const ruta of ["/api/v1/puestos", "/api/v1/productos", "/api/v1/inventario"]) {
      expect((await request.get(`${API}${ruta}`, { headers: auth(AUTH_CLIENTE) })).status(), ruta).toBe(403);
    }
  });
});

test.describe("trabajador de puesto", () => {
  test.beforeEach(async ({ context }) => {
    await iniciarSesion(context, AUTH_TRABAJADOR);
  });

  test("ve su turno y su puesto asignado; registra un ingreso y lo revierte", async ({ page }) => {
    await page.goto("/panel");
    await expect(page.getByRole("heading", { level: 1, name: "Mi turno" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Puestos asignados" })).toContainText("DEMO-A1");
    await page.getByRole("link", { name: /^Inventario/ }).first().click();
    await expect(page).toHaveURL(/\/panel\/inventario$/);
    await expect(page.getByRole("heading", { level: 1, name: "Inventario" })).toBeVisible();
    // Solo productos de su puesto.
    await expect(page.getByRole("button", { name: /Palta fuerte/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Papa/ })).toHaveCount(0);

    await page.getByRole("button", { name: /Palta fuerte/ }).click();
    const inventario = page.getByRole("region", { name: "Inventario" });
    const disponible = inventario.locator("dt", { hasText: "Disponible" }).locator("xpath=following-sibling::dd[1]");
    await expect(disponible).toHaveText(/^\d+$/);
    const antes = Number(await disponible.textContent());
    await inventario.getByLabel("Tipo de movimiento").selectOption("INGRESO");
    await inventario.getByLabel("Cantidad", { exact: true }).fill("2");
    await inventario.getByRole("button", { name: "Registrar movimiento" }).click();
    await expect(disponible).toHaveText(String(antes + 2));
    await inventario.getByLabel("Tipo de movimiento").selectOption("AJUSTE");
    await inventario.getByLabel("Cantidad", { exact: true }).fill("-2");
    await inventario.getByLabel(/Motivo/).fill("Reversión de la prueba automática (trabajador)");
    await inventario.getByRole("button", { name: "Registrar movimiento" }).click();
    await expect(disponible).toHaveText(String(antes));
  });

  test("el servidor limita al trabajador: no edita precios, no publica y no toca otros puestos", async ({ request }) => {
    const palta = await productoDelCatalogo(request, "palta");
    const papa = await productoDelCatalogo(request, "papa");
    expect(palta.puesto.codigo).toBe("DEMO-A1");
    expect(papa.puesto.codigo).not.toBe("DEMO-A1");
    const h = auth(AUTH_TRABAJADOR);
    expect((await request.patch(`${API}/api/v1/productos/${palta.id}`, { headers: h, data: { precio: "0.10" } })).status()).toBe(403);
    expect((await request.patch(`${API}/api/v1/productos/${palta.id}/estado`, { headers: h, data: { accion: "DESACTIVAR" } })).status()).toBe(403);
    expect((await request.post(`${API}/api/v1/productos`, { headers: h, data: {} })).status()).toBe(403);
    expect((await request.post(`${API}/api/v1/inventario/productos/${papa.id}/movimientos`, { headers: h, data: { tipo: "INGRESO", cantidad: 1 } })).status()).toBe(403);
    expect((await request.get(`${API}/api/v1/productos/${papa.id}`, { headers: h })).status()).toBe(403);
    // Lectura permitida en su puesto, y el listado solo trae productos de DEMO-A1.
    expect((await request.get(`${API}/api/v1/productos/${palta.id}`, { headers: h })).status()).toBe(200);
    const lista = await (await request.get(`${API}/api/v1/productos?limite=100`, { headers: h })).json();
    expect(lista.total).toBeGreaterThan(0);
    expect(new Set(lista.datos.map((p: { puestoId: string }) => p.puestoId))).toEqual(new Set([palta.puesto.id]));
    // Asignar trabajadores es exclusivo del administrador.
    expect((await request.put(`${API}/api/v1/puestos/${papa.puesto.id}/trabajadores/00000000-0000-4000-8000-000000000001`, { headers: h })).status()).toBe(403);
  });

  test("navegación móvil: la barra inferior lleva al inventario", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    const barra = page.getByRole("navigation", { name: "Accesos rápidos" });
    await expect(barra.getByRole("link", { name: "Inventario" })).toHaveAttribute("href", "/panel/inventario");
    await barra.getByRole("link", { name: "Inventario" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Inventario" })).toBeVisible();
  });
});

test.describe("administración", () => {
  test("asigna un trabajador a otro puesto desde el panel y lo retira", async ({ page, context, request }) => {
    await iniciarSesion(context, AUTH_ADMIN);
    const papa = await productoDelCatalogo(request, "papa");
    await page.goto("/panel");
    await expect(page.getByRole("heading", { level: 1, name: "Administración del mercado" })).toBeVisible();
    await page.getByRole("link", { name: /Puestos y trabajadores/ }).click();
    const fila = page.getByRole("row").filter({ hasText: papa.puesto.codigo });
    await fila.getByRole("button", { name: "Trabajadores" }).click();
    await page.getByLabel("Asignar trabajador").selectOption({ label: "Teo Trabajador (trabajador.local@demo.mercado.test)" });
    await page.getByRole("button", { name: "Asignar" }).click();
    await expect(page.getByRole("status").filter({ hasText: `ahora opera en el puesto ${papa.puesto.codigo}` })).toBeVisible();

    // El permiso es real: ahora el trabajador puede consultar el inventario de la papa.
    expect((await request.get(`${API}/api/v1/inventario/productos/${papa.id}`, { headers: auth(AUTH_TRABAJADOR) })).status()).toBe(200);

    await page.getByRole("button", { name: "Retirar" }).click();
    await expect(page.getByRole("status").filter({ hasText: "ya no opera en el puesto" })).toBeVisible();
    expect((await request.get(`${API}/api/v1/inventario/productos/${papa.id}`, { headers: auth(AUTH_TRABAJADOR) })).status()).toBe(403);
  });

  test("el administrador consulta el inventario de todos los puestos pero no lo modifica", async ({ request }) => {
    const papa = await productoDelCatalogo(request, "papa");
    const h = auth(AUTH_ADMIN);
    expect((await request.get(`${API}/api/v1/inventario/productos/${papa.id}`, { headers: h })).status()).toBe(200);
    expect((await request.post(`${API}/api/v1/inventario/productos/${papa.id}/movimientos`, { headers: h, data: { tipo: "INGRESO", cantidad: 1 } })).status()).toBe(403);
  });
});

test("cabeceras de seguridad en la API y en el frontend", async ({ request }) => {
  const api = await request.get(`${API}/api/v1/salud`);
  expect(api.headers()["x-content-type-options"]).toBe("nosniff");
  expect(api.headers()["x-powered-by"]).toBeUndefined();
  const web = await request.get("/login");
  expect(web.headers()["x-frame-options"]).toBe("DENY");
  expect(web.headers()["x-content-type-options"]).toBe("nosniff");
  expect(web.headers()["referrer-policy"]).toBe("strict-origin-when-cross-origin");
});
