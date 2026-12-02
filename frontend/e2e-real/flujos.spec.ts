import { expect, test } from "@playwright/test";
import { AUTH_CLIENTE, AUTH_COMERCIANTE, iniciarSesion } from "./sesion";

/**
 * Recorridos con la API y la base REALES (`mercado_dev`), sin red simulada (ver playwright.real.config.ts). Cada prueba
 * deja los datos como los encontró: vacía el carrito y revierte los movimientos de inventario que registra.
 */
const API = "http://localhost:3120";

test.describe("visitante", () => {
  test("inicio con datos reales, carrusel con video sin sonido, avance automático, pausa y búsqueda", async ({ page }) => {
    await page.goto("/");
    const carrusel = page.getByRole("region", { name: "Mensajes del mercado" });
    await expect(carrusel.getByRole("heading", { level: 2 })).toHaveText("Frescura del mercado");
    await expect(carrusel.getByRole("link", { name: "USDAgov, Dominio público" })).toHaveAttribute("href", /commons\.wikimedia\.org/);
    // El primer mensaje es un video real: reproduciéndose y SIN sonido.
    await page.mouse.move(0, 0);
    await page.waitForFunction(() => {
      const v = document.querySelector("video");
      return !!v && !v.paused && v.currentTime > 0.5;
    }, null, { timeout: 20_000 });
    expect(await page.evaluate(() => (document.querySelector("video") as HTMLVideoElement).muted)).toBe(true);
    // Al terminar el video (8 s) avanza solo, con fundido, al siguiente mensaje.
    await expect(carrusel.getByRole("heading", { level: 2 })).toHaveText("Comerciantes locales", { timeout: 15_000 });
    // «Pausar» detiene el avance (y el video).
    await carrusel.getByRole("button", { name: "Pausar el carrusel" }).click();
    await page.mouse.move(0, 0);
    await page.waitForTimeout(3_000);
    await expect(carrusel.getByRole("heading", { level: 2 })).toHaveText("Comerciantes locales");
    expect(await page.evaluate(() => (document.querySelector("video") as HTMLVideoElement | null)?.paused ?? true)).toBe(true);

    await expect(page.getByRole("region", { name: "Novedades del mercado" }).getByRole("heading", { name: "Palta fuerte" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ingresar para agregar Palta fuerte al carrito" })).toHaveAttribute("href", "/login");

    await page.getByRole("searchbox", { name: "Buscar productos" }).fill("papa");
    await page.getByRole("button", { name: "Buscar" }).click();
    await expect(page).toHaveURL(/\/catalogo\?q=papa/);
    await expect(page.getByRole("heading", { name: "Papa amarilla" })).toBeVisible();
    await expect(page.getByText("1 producto", { exact: true })).toBeVisible();
  });

  test("catálogo: filtro por categoría, orden y detalle", async ({ page }) => {
    await page.goto("/catalogo");
    await expect(page.getByText("20 productos", { exact: true })).toBeVisible();
    // En escritorio las categorías están en el panel lateral (la fila de fichas es solo para móvil).
    await page.locator("aside").getByRole("button", { name: "Frutas", exact: true }).click();
    await expect(page.getByText("5 productos", { exact: true })).toBeVisible();
    await page.getByLabel("Ordenar por").selectOption("precio_asc");
    await expect(page.locator("article h3").first()).toHaveText("Plátano de seda");
    await page.getByRole("link", { name: /Mango Kent/ }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "Mango Kent" })).toBeVisible();
    // Precio y unidad van en elementos distintos: se comprueba el conjunto sin depender del espacio entre ellos.
    await expect(page.locator("p", { hasText: /S\/ 6\.00\s*por kilogramo/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Frutería La Cosecha/ })).toHaveAttribute("href", /puestoId=/);
    await expect(page.getByRole("link", { name: "Ingresar para comprar" })).toBeVisible();
  });
});

test.describe("cliente", () => {
  test.beforeEach(async ({ context, request }) => {
    const token = await iniciarSesion(context, AUTH_CLIENTE);
    await request.delete(`${API}/api/v1/carrito`, { headers: { Authorization: `Bearer ${token}` } });
  });

  test("carrito multivendedor: agregar desde la tarjeta y el detalle, cambiar cantidades, quitar y vaciar", async ({ page }) => {
    await page.goto("/catalogo");
    const agregarPalta = page.getByRole("button", { name: "Agregar Palta fuerte al carrito" });
    await agregarPalta.click();
    await expect(agregarPalta).toContainText("Agregado");
    await expect(page.getByRole("status").filter({ hasText: "Palta fuerte agregado al carrito" })).toBeVisible();

    await page.goto("/catalogo?q=papa");
    await page.getByRole("link", { name: /Papa amarilla/ }).first().click();
    await page.getByRole("button", { name: "Aumentar cantidad" }).click();
    await expect(page.getByLabel("Cantidad", { exact: true })).toHaveValue("2");
    await page.getByRole("button", { name: "Agregar al carrito" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Agregado al carrito" })).toContainText("S/ 16.10");

    await page.getByRole("link", { name: "Ver mi carrito" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Mi carrito" })).toBeVisible();
    await expect(page.getByRole("region", { name: "DEMO-A1 · Frutería La Cosecha" })).toBeVisible();
    await expect(page.getByRole("region", { name: "DEMO-B2 · Verduras El Huerto" })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Resumen del carrito" })).toContainText("S/ 16.10");

    await page.getByRole("button", { name: "Sumar uno a Palta fuerte" }).click();
    await expect(page.getByRole("region", { name: "DEMO-A1 · Frutería La Cosecha" })).toContainText("S/ 17.00");
    await expect(page.getByRole("complementary", { name: "Resumen del carrito" })).toContainText("S/ 24.60");

    await page.getByRole("region", { name: "DEMO-B2 · Verduras El Huerto" }).getByRole("button", { name: "Quitar" }).click();
    await expect(page.getByRole("region", { name: "DEMO-B2 · Verduras El Huerto" })).toHaveCount(0);

    await page.getByRole("button", { name: "Vaciar carrito" }).click();
    await page.getByRole("button", { name: "Confirmar" }).click();
    await expect(page.getByText("Su carrito está vacío.")).toBeVisible();
  });

  test("sin stock suficiente: el servidor rechaza y la interfaz muestra su mensaje", async ({ page }) => {
    await page.goto("/catalogo?q=queso");
    await page.getByRole("link", { name: /Queso fresco/ }).first().click();
    await page.getByLabel("Cantidad", { exact: true }).fill("9999");
    await page.getByRole("button", { name: "Agregar al carrito" }).click();
    // (El anunciador de rutas de Next.js también tiene role="alert": se filtra por el texto del servidor.)
    await expect(page.getByRole("alert").filter({ hasText: /stock/i })).toContainText(/No hay stock suficiente: quedan \d+/);
  });

  test("un cliente no entra al panel de comerciantes", async ({ page }) => {
    await page.goto("/panel/productos");
    await expect(page.getByRole("heading", { name: "Acceso restringido" })).toBeVisible();
    await expect(page.getByText("Su rol (CLIENTE) no tiene acceso a esta sección.")).toBeVisible();
  });
});

test.describe("comerciante", () => {
  test("inventario: ve el stock, registra un ingreso y lo revierte con un ajuste", async ({ page, context }) => {
    await iniciarSesion(context, AUTH_COMERCIANTE);
    await page.goto("/panel/productos");
    await expect(page.getByRole("heading", { level: 1, name: "Mis productos" })).toBeVisible();
    const fila = page.getByRole("listitem").filter({ hasText: "Palta fuerte" });
    await expect(fila).toContainText(/[\d.]+ kg disponibles/);
    await fila.getByRole("link", { name: "Editar y existencias" }).click();

    const inventario = page.getByRole("region", { name: "Inventario" });
    const disponible = inventario.getByTestId("existencias-Disponible");
    await expect(disponible).toHaveText(/^[\d.]+ kg$/);
    const antes = Number((await disponible.textContent())!.replace(" kg", ""));

    // «Agregar mercadería nueva» es la operación inicial: no hace falta elegir «Devolución».
    await inventario.getByLabel("Cantidad en kg").fill("5");
    await inventario.getByRole("button", { name: "Registrar ingreso" }).click();
    await expect(inventario.getByRole("status").filter({ hasText: "Disponible ahora" })).toContainText(`Disponible ahora: ${antes + 5} kg.`);
    await expect(disponible).toHaveText(`${antes + 5} kg`);

    // Una corrección sin motivo se rechaza antes de enviarse.
    await inventario.getByLabel("Tipo de movimiento").selectOption("AJUSTE");
    await inventario.getByLabel("Cantidad en kg").fill("5");
    await inventario.getByRole("button", { name: "Registrar corrección" }).click();
    await expect(inventario.getByRole("alert")).toHaveText("Una corrección requiere indicar el motivo.");
    await inventario.getByLabel(/Motivo/).fill("Reversión de la prueba automática");
    await inventario.getByRole("button", { name: "Registrar corrección" }).click();
    await expect(disponible).toHaveText(`${antes} kg`);
    await expect(inventario.getByRole("listitem").first()).toContainText("Corrección de existencias");
  });

  test("el servidor impide modificar el inventario de otro puesto (403)", async ({ request }) => {
    const { firmarToken } = await import("./sesion");
    const token = firmarToken(AUTH_COMERCIANTE);
    const papa = await (await request.get(`${API}/api/v1/catalogo/productos?q=papa`)).json();
    const r = await request.post(`${API}/api/v1/inventario/productos/${papa.datos[0].id}/movimientos`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { tipo: "INGRESO", cantidad: 1 },
    });
    expect(r.status()).toBe(403);
  });
});

test.describe("disponibilidad (spec 004, E6-B)", () => {
  test("sin unidades disponibles el catálogo público muestra «Agotado» y no expone cantidades", async ({ page, request }) => {
    const { firmarToken } = await import("./sesion");
    const h = { Authorization: `Bearer ${firmarToken(AUTH_COMERCIANTE)}` };
    const lista = await (await request.get(`${API}/api/v1/catalogo/productos?q=mandarina`)).json();
    const mandarina = lista.datos[0];
    expect(mandarina.disponible).toBe(true);
    expect(JSON.stringify(lista)).not.toMatch(/stockFisico|stockReservado|stockDisponible/);
    const inv = await (await request.get(`${API}/api/v1/inventario/productos/${mandarina.id}`, { headers: h })).json();
    const disponibles: number = inv.stockDisponible;
    expect(disponibles).toBeGreaterThan(0);
    await request.post(`${API}/api/v1/inventario/productos/${mandarina.id}/movimientos`, { headers: h, data: { tipo: "AJUSTE", cantidad: -disponibles, motivo: "Prueba automática: agotar" } });
    try {
      const detalle = await (await request.get(`${API}/api/v1/catalogo/productos/${mandarina.id}`)).json();
      expect(detalle.disponible).toBe(false);
      await page.goto("/catalogo?q=mandarina");
      const tarjeta = page.locator("article").filter({ hasText: "Mandarina" });
      await expect(tarjeta.getByText("Agotado", { exact: true }).first()).toBeVisible();
      await expect(tarjeta.getByRole("button", { name: "Mandarina: agotado" })).toBeDisabled();
      await tarjeta.getByRole("link").first().click();
      await expect(page.getByRole("status").filter({ hasText: "Agotado." })).toBeVisible();
    } finally {
      await request.post(`${API}/api/v1/inventario/productos/${mandarina.id}/movimientos`, { headers: h, data: { tipo: "AJUSTE", cantidad: disponibles, motivo: "Prueba automática: reponer" } });
    }
    expect((await (await request.get(`${API}/api/v1/catalogo/productos/${mandarina.id}`)).json()).disponible).toBe(true);
  });
});

test("salud: la API y la base de datos responden (health check del despliegue)", async ({ request }) => {
  const r = await request.get(`${API}/api/v1/salud`);
  expect(r.status()).toBe(200);
  expect(await r.json()).toMatchObject({ estado: "ok", baseDatos: "ok" });
});
