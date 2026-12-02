import { type APIRequestContext, expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { AUTH_CLIENTE, AUTH_COMERCIANTE, firmarToken, iniciarSesion } from "./sesion";

/**
 * Inventario por unidad, cantidades decimales y publicación, con la API y PostgreSQL REALES (`mercado_dev`), sin red simulada.
 * Recorre lo que hace un comerciante con Palta fuerte (por kilogramo) y Culantro (por manojo): crear el producto paso a paso,
 * registrar 10.5 kg, publicar, que un cliente compre 1.5 kg, reservar al confirmar, liberar al cancelar, descontar al entregar,
 * rechazar fracciones en manojos y más de lo disponible, 403 entre comerciantes y publicar / ocultar / agotar.
 *
 * Los productos de la prueba se rotulan «E2E» y se crean en el puesto de demostración; al terminar quedan OCULTOS y sin
 * existencias. Los pedidos son inmutables y quedan registrados (los cancelados liberan su reserva). Corre en escritorio y móvil.
 */
const API = process.env.E2E_API ?? "http://localhost:3120";
const h = (sub: string) => ({ Authorization: `Bearer ${firmarToken(sub)}` });
const sufijo = Date.now().toString(36).slice(-5).toUpperCase();
const CAPTURAS = process.env.CAPTURAS_INVENTARIO ?? "test-results/real/capturas-inventario";

type Existencias = { unidadVenta: string; stockFisico: number; stockReservado: number; stockDisponible: number };
type Carrito = { total: string; puestos: { items: { cantidad: number; subtotal: string; estado: string; disponible: number }[] }[] };
type Pedido = { id: string; total: string; subpedidos: { id: string; subtotal: string; lineas: { cantidad: number; subtotal: string }[] }[] };

const estado: { kilo?: string; manojo?: string; nombreKilo: string; nombreManojo: string } = { nombreKilo: "", nombreManojo: "" };

const existencias = async (request: APIRequestContext, id: string): Promise<Existencias> => (await request.get(`${API}/api/v1/inventario/productos/${id}`, { headers: h(AUTH_COMERCIANTE) })).json();
const movimiento = (request: APIRequestContext, id: string, data: object, sub = AUTH_COMERCIANTE) =>
  request.post(`${API}/api/v1/inventario/productos/${id}/movimientos`, { headers: h(sub), data });
const carritoVacio = (request: APIRequestContext) => request.delete(`${API}/api/v1/carrito`, { headers: h(AUTH_CLIENTE) });
const agregar = (request: APIRequestContext, productoId: string, cantidad: unknown) => request.post(`${API}/api/v1/carrito/items`, { headers: h(AUTH_CLIENTE), data: { productoId, cantidad } });
const pedir = (request: APIRequestContext, k: string) => request.post(`${API}/api/v1/pedidos`, { headers: h(AUTH_CLIENTE), data: { claveIdempotencia: `e2e:${sufijo}:${k}:${Date.now()}` } });
const categoria = async (request: APIRequestContext, nombre: string) => ((await (await request.get(`${API}/api/v1/categorias`)).json()) as { id: string; nombre: string }[]).find((c) => c.nombre === nombre)!.id;

test.describe.configure({ mode: "serial" });

test.beforeAll(({}, info) => {
  // Un worker puede reutilizar este módulo entre proyectos (escritorio y móvil): cada proyecto crea sus propios productos.
  const marca = `${sufijo}${info.project.name === "movil" ? "M" : "D"}`;
  estado.kilo = undefined;
  estado.manojo = undefined;
  estado.nombreKilo = `E2E Palta kilos ${marca}`;
  estado.nombreManojo = `E2E Culantro ${marca}`;
  mkdirSync(CAPTURAS, { recursive: true });
});

test.afterAll(async ({ request }) => {
  // Deja el puesto como lo encontró: sin carritos ni pedidos abiertos, y los productos de la prueba ocultos y sin existencias.
  await carritoVacio(request);
  const pedidos = (await (await request.get(`${API}/api/v1/pedidos?limite=50`, { headers: h(AUTH_CLIENTE) })).json()) as { datos: { id: string; estadoGeneral: string }[] };
  for (const p of pedidos.datos) if (["ESPERANDO_PAGO", "MIXTO"].includes(p.estadoGeneral)) await request.post(`${API}/api/v1/pedidos/${p.id}/cancelacion`, { headers: h(AUTH_CLIENTE) });
  for (const id of [estado.kilo, estado.manojo]) {
    if (!id) continue;
    const e = await existencias(request, id);
    if (e.stockDisponible > 0) await movimiento(request, id, { tipo: "AJUSTE", cantidad: -e.stockDisponible, motivo: "Prueba automática: dejar sin existencias" });
    await request.patch(`${API}/api/v1/productos/${id}/estado`, { headers: h(AUTH_COMERCIANTE), data: { accion: "DESACTIVAR" } });
  }
});

test("1 · crear un producto por kilogramo paso a paso: se guarda como borrador y recargar no lo duplica", async ({ page, context, request }, info) => {
  await iniciarSesion(context, AUTH_COMERCIANTE);
  await page.goto("/panel/productos/nuevo");
  await expect(page.getByRole("navigation", { name: "Pasos del producto" })).toContainText("Fotografía");
  await page.getByLabel("Categoría").selectOption({ label: "Frutas" });
  await page.getByLabel("Nombre del producto").fill(estado.nombreKilo);
  await page.getByLabel("Nombre del producto").press("Tab");
  await expect(page.getByLabel("Unidad de venta")).toHaveValue("KILOGRAMO");
  await expect(page.getByText(/Sugerida según/)).toBeVisible();
  await page.getByLabel("Precio por kg (S/)").fill("8.50");
  await page.screenshot({ path: `${CAPTURAS}/01-nuevo-${info.project.name}.png`, fullPage: true });
  await page.getByRole("button", { name: "Guardar y continuar" }).click();
  await page.waitForURL(/\/panel\/productos\/[0-9a-f-]{36}\?nuevo=1/);
  estado.kilo = page.url().match(/productos\/([0-9a-f-]{36})/)![1];

  await expect(page.getByText("Producto guardado como borrador")).toBeVisible();
  await expect(page.getByTestId("nombre-producto")).toHaveText(estado.nombreKilo);
  await expect(page.locator('[data-situacion="BORRADOR"]').first()).toBeVisible();
  // Sin fotografía ni existencias: lo ya guardado se conserva y se puede continuar después.
  await expect(page.getByRole("navigation", { name: "Pasos del producto" })).toContainText("Datos");
  await page.reload();
  await expect(page.getByTestId("nombre-producto")).toHaveText(estado.nombreKilo);
  const propios = (await (await request.get(`${API}/api/v1/productos?limite=100`, { headers: h(AUTH_COMERCIANTE) })).json()) as { datos: { nombre: string; estado: string }[] };
  expect(propios.datos.filter((p) => p.nombre === estado.nombreKilo)).toHaveLength(1);

  // Un segundo intento con el mismo nombre avisa y no crea otro producto.
  await page.goto("/panel/productos/nuevo");
  await page.getByLabel("Categoría").selectOption({ label: "Frutas" });
  await page.getByLabel("Nombre del producto").fill(estado.nombreKilo);
  await page.getByLabel("Precio por kg (S/)").fill("8.50");
  await page.getByRole("button", { name: "Guardar y continuar" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Ya tiene un producto llamado" })).toBeVisible();
  const igual = (await (await request.get(`${API}/api/v1/productos?limite=100`, { headers: h(AUTH_COMERCIANTE) })).json()) as { datos: { nombre: string }[] };
  expect(igual.datos.filter((p) => p.nombre === estado.nombreKilo)).toHaveLength(1);
});

test("2 · registrar 10.5 kg: el inventario muestra la unidad y la API guarda el decimal exacto", async ({ page, context, request }, info) => {
  await iniciarSesion(context, AUTH_COMERCIANTE);
  await page.goto(`/panel/productos/${estado.kilo}`);
  const inv = page.getByRole("region", { name: "Inventario" });
  await expect(inv.getByTestId("existencias-Disponible")).toHaveText("0 kg");
  await expect(inv.getByRole("option", { name: "Agregar mercadería nueva" })).toHaveCount(1);
  await inv.getByLabel("Cantidad en kg").fill("10,5");
  await inv.getByLabel(/Motivo/).fill("Compra al proveedor");
  await expect(inv.getByTestId("vista-previa")).toContainText("10.5 kg");
  await inv.getByRole("button", { name: "Registrar ingreso" }).click();
  await expect(inv.getByRole("status").filter({ hasText: "Disponible ahora" })).toContainText("10.5 kg");
  await expect(inv.getByTestId("existencias-Disponible")).toHaveText("10.5 kg");
  await expect(inv.getByTestId("existencias-En el puesto")).toHaveText("10.5 kg");
  await expect(inv.getByTestId("existencias-Reservado")).toHaveText("0 kg");
  await expect(inv.getByRole("listitem").first()).toContainText("+10.5 kg");
  await expect(inv.getByRole("listitem").first()).toContainText("Compra al proveedor");
  expect(await existencias(request, estado.kilo!)).toMatchObject({ unidadVenta: "KILOGRAMO", stockFisico: 10.5, stockReservado: 0, stockDisponible: 10.5 });
  // Más de 3 decimales se rechaza antes de enviarse; la API también lo rechaza.
  await inv.getByLabel("Cantidad en kg").fill("1.2345");
  await inv.getByRole("button", { name: "Registrar ingreso" }).click();
  await expect(inv.getByRole("alert")).toContainText("3 decimales");
  expect((await movimiento(request, estado.kilo!, { tipo: "INGRESO", cantidad: 1.2345 })).status()).toBe(400);
  await page.screenshot({ path: `${CAPTURAS}/02-inventario-kg-${info.project.name}.png`, fullPage: true });
});

test("3 · publicar: el producto con existencias aparece en el catálogo y se puede ocultar y volver a publicar", async ({ page, context, request }, info) => {
  await iniciarSesion(context, AUTH_COMERCIANTE);
  await page.goto(`/panel/productos/${estado.kilo}`);
  const pub = page.getByRole("region", { name: "Publicación del producto" });
  await expect(pub.locator('[data-situacion="BORRADOR"]')).toBeVisible();
  await pub.getByRole("button", { name: "Publicar producto" }).click();
  await expect(pub.locator('[data-situacion="PUBLICADO"]')).toBeVisible();
  await expect(pub.getByRole("button", { name: "Ocultar del catálogo" })).toBeVisible();
  const visible = (await (await request.get(`${API}/api/v1/catalogo/productos?q=${encodeURIComponent(estado.nombreKilo)}`)).json()) as { datos: { disponible: boolean }[] };
  expect(visible.datos).toHaveLength(1);
  expect(visible.datos[0]!.disponible).toBe(true);
  await page.screenshot({ path: `${CAPTURAS}/03-publicado-${info.project.name}.png`, fullPage: true });

  // Ocultar ≠ Agotado: oculto no se ve en el catálogo aunque tenga existencias.
  await pub.getByRole("button", { name: "Ocultar del catálogo" }).click();
  await expect(pub.locator('[data-situacion="OCULTO"]')).toBeVisible();
  const oculto = (await (await request.get(`${API}/api/v1/catalogo/productos?q=${encodeURIComponent(estado.nombreKilo)}`)).json()) as { datos: unknown[] };
  expect(oculto.datos).toHaveLength(0);
  await pub.getByRole("button", { name: "Publicar producto" }).click();
  await expect(pub.locator('[data-situacion="PUBLICADO"]')).toBeVisible();
});

test("4 · un cliente compra 1.5 kg, el pedido reserva, cancelar libera y no se vende más de lo disponible", async ({ request }) => {
  const id = estado.kilo!;
  await carritoVacio(request);
  // 1.5 kg a S/ 8.50 = S/ 12.75 exactos.
  const a = await agregar(request, id, 1.5);
  expect(a.status(), await a.text()).toBe(201); // POST: creado
  let carrito = (await a.json()) as Carrito;
  expect(carrito.total).toBe("12.75");
  expect(carrito.puestos[0]!.items[0]).toMatchObject({ cantidad: 1.5, subtotal: "12.75", estado: "OK", disponible: 10.5 });
  // Sumar 0.25 + 0.25 + … es exacto; pasarse por una milésima se rechaza.
  expect((await agregar(request, id, 9)).status()).toBe(201); // 10.5 en total
  expect((await agregar(request, id, 0.001)).status()).toBe(409);
  expect((await request.patch(`${API}/api/v1/carrito/items/${id}`, { headers: h(AUTH_CLIENTE), data: { cantidad: 10.501 } })).status()).toBe(409);
  expect((await request.patch(`${API}/api/v1/carrito/items/${id}`, { headers: h(AUTH_CLIENTE), data: { cantidad: 1.5 } })).status()).toBe(200);
  expect((await agregar(request, id, 1.2345)).status()).toBe(400);
  expect((await agregar(request, id, "1.5")).status()).toBe(400);
  carrito = (await (await request.get(`${API}/api/v1/carrito`, { headers: h(AUTH_CLIENTE) })).json()) as Carrito;
  expect(carrito.total).toBe("12.75");

  // Confirmar el pedido reserva 1.5 kg.
  const r = await pedir(request, "reserva");
  expect(r.status(), await r.text()).toBe(201);
  const pedido = (await r.json()) as Pedido;
  expect(pedido.total).toBe("12.75");
  expect(pedido.subpedidos[0]!.lineas[0]).toMatchObject({ cantidad: 1.5, subtotal: "12.75" });
  expect(await existencias(request, id)).toMatchObject({ stockFisico: 10.5, stockReservado: 1.5, stockDisponible: 9 });

  // Cancelar libera exactamente lo reservado.
  expect((await request.post(`${API}/api/v1/pedidos/${pedido.id}/cancelacion`, { headers: h(AUTH_CLIENTE) })).status()).toBe(201);
  expect(await existencias(request, id)).toMatchObject({ stockFisico: 10.5, stockReservado: 0, stockDisponible: 10.5 });

  // Intentar vender más de lo disponible: el servidor lo rechaza y no reserva nada.
  await carritoVacio(request);
  expect((await agregar(request, id, 10.5)).status()).toBe(201);
  const otra = await movimiento(request, id, { tipo: "AJUSTE", cantidad: -1, motivo: "Prueba automática: dejar menos de lo que hay en el carrito" });
  expect(otra.status()).toBe(201);
  const rechazado = await pedir(request, "sin-stock");
  expect(rechazado.status()).toBe(409);
  expect(await existencias(request, id)).toMatchObject({ stockFisico: 9.5, stockReservado: 0 });
  expect((await movimiento(request, id, { tipo: "INGRESO", cantidad: 1, motivo: "Prueba automática: restituir" })).status()).toBe(201);
  await carritoVacio(request);
});

test("5 · entregar descuenta las existencias; el historial conserva los motivos", async ({ request, page, context }, info) => {
  const id = estado.kilo!;
  await carritoVacio(request);
  expect((await agregar(request, id, 0.25)).status()).toBe(201);
  const r = await pedir(request, "entrega");
  expect(r.status(), await r.text()).toBe(201);
  const pedido = (await r.json()) as Pedido;
  expect(pedido.total).toBe("2.13"); // 8.50 × 0.25 = 2.125 → 2.13 (mitad hacia arriba)
  expect(await existencias(request, id)).toMatchObject({ stockFisico: 10.5, stockReservado: 0.25, stockDisponible: 10.25 });
  const parte = pedido.subpedidos[0]!;
  for (const e of ["EN_PREPARACION", "LISTO_PARA_RETIRO", "ENTREGADO"]) {
    const c = await request.patch(`${API}/api/v1/subpedidos/${parte.id}/estado`, { headers: h(AUTH_COMERCIANTE), data: { estado: e } });
    expect(c.status(), `${e}: ${await c.text()}`).toBe(200);
  }
  expect(await existencias(request, id)).toMatchObject({ stockFisico: 10.25, stockReservado: 0, stockDisponible: 10.25 });
  const mov = (await (await request.get(`${API}/api/v1/inventario/productos/${id}/movimientos?limite=20`, { headers: h(AUTH_COMERCIANTE) })).json()) as { datos: { tipo: string; variacionFisica: number; motivo: string | null }[] };
  expect(mov.datos.some((m) => m.tipo === "VENTA" && m.variacionFisica === -0.25)).toBe(true);
  expect(mov.datos.some((m) => m.tipo === "INGRESO" && m.variacionFisica === 10.5 && m.motivo === "Compra al proveedor")).toBe(true);
  await iniciarSesion(context, AUTH_COMERCIANTE);
  await page.goto(`/panel/productos/${id}`);
  const inv = page.getByRole("region", { name: "Inventario" });
  await expect(inv.getByTestId("existencias-En el puesto")).toHaveText("10.25 kg");
  await expect(inv.getByRole("list").first()).toContainText("Entregado a un cliente");
  await page.screenshot({ path: `${CAPTURAS}/05-historial-${info.project.name}.png`, fullPage: true });
});

test("6 · publicado sin existencias se muestra «Agotado», no se puede comprar y no es lo mismo que oculto", async ({ page, context, request, baseURL }, info) => {
  const id = estado.kilo!;
  const e = await existencias(request, id);
  expect((await movimiento(request, id, { tipo: "AJUSTE", cantidad: -e.stockDisponible, motivo: "Prueba automática: agotar" })).status()).toBe(201);
  await iniciarSesion(context, AUTH_COMERCIANTE);
  await page.goto(`/panel/productos/${id}`);
  const pub = page.getByRole("region", { name: "Publicación del producto" });
  await expect(pub.locator('[data-situacion="AGOTADO"]')).toBeVisible();
  await expect(pub.getByRole("button", { name: "Agregar existencias" })).toBeVisible();
  await expect(pub.getByRole("button", { name: "Ocultar del catálogo" })).toBeVisible();
  await page.screenshot({ path: `${CAPTURAS}/06-agotado-panel-${info.project.name}.png`, fullPage: true });
  await page.goto("/panel/productos");
  const fila = page.getByRole("listitem").filter({ hasText: estado.nombreKilo });
  await expect(fila.locator('[data-situacion="AGOTADO"]')).toBeVisible();
  await expect(fila).toContainText("Sin existencias");

  // Catálogo público: Agotado y sin compra (la API lo rechaza igual).
  const cat = (await (await request.get(`${API}/api/v1/catalogo/productos?q=${encodeURIComponent(estado.nombreKilo)}`)).json()) as { datos: { disponible: boolean }[] };
  expect(cat.datos).toHaveLength(1);
  expect(cat.datos[0]!.disponible).toBe(false);
  await carritoVacio(request);
  expect((await agregar(request, id, 0.25)).status()).toBe(409);
  const publico = await context.browser()!.newContext({ locale: "es-PE" });
  const visitante = await publico.newPage();
  await visitante.goto(`${baseURL}/catalogo?q=${encodeURIComponent(estado.nombreKilo)}`);
  const tarjeta = visitante.locator("article").filter({ hasText: estado.nombreKilo });
  await expect(tarjeta.getByText("Agotado", { exact: true }).first()).toBeVisible();
  await visitante.screenshot({ path: `${CAPTURAS}/06-agotado-catalogo-${info.project.name}.png` });
  await publico.close();

  // «Agregar existencias» devuelve el producto a la venta sin volver a publicarlo.
  await page.goto(`/panel/productos/${id}`);
  await page.getByRole("region", { name: "Publicación del producto" }).getByRole("button", { name: "Agregar existencias" }).click();
  await expect(page.getByLabel("Cantidad en kg")).toBeFocused();
  await page.getByLabel("Cantidad en kg").fill("2.5");
  await page.getByRole("button", { name: "Registrar ingreso" }).click();
  await expect(page.getByRole("region", { name: "Publicación del producto" }).locator('[data-situacion="PUBLICADO"]')).toBeVisible();

  // Oculto (retirado a propósito) se distingue de Agotado.
  await page.getByRole("button", { name: "Ocultar del catálogo" }).click();
  await expect(page.getByRole("region", { name: "Publicación del producto" }).locator('[data-situacion="OCULTO"]')).toBeVisible();
});

test("7 · un producto por manojo no admite fracciones; los movimientos se registran en manojos", async ({ page, context, request }, info) => {
  const cat = await categoria(request, "Verduras");
  const crear = await request.post(`${API}/api/v1/productos`, {
    headers: h(AUTH_COMERCIANTE),
    data: { puestoId: ((await (await request.get(`${API}/api/v1/puestos`, { headers: h(AUTH_COMERCIANTE) })).json()) as { id: string }[])[0]!.id, categoriaId: cat, nombre: estado.nombreManojo, precio: "1.50", unidadVenta: "MANOJO" },
  });
  expect(crear.status(), await crear.text()).toBe(201);
  estado.manojo = ((await crear.json()) as { id: string }).id;
  const id = estado.manojo;
  // Por API: las fracciones se rechazan en ingreso, devolución y ajuste; los enteros se aceptan.
  for (const tipo of ["INGRESO", "DEVOLUCION", "AJUSTE"]) {
    expect((await movimiento(request, id, { tipo, cantidad: 1.5, motivo: "x" })).status(), tipo).toBe(400);
  }
  const ok = await movimiento(request, id, { tipo: "INGRESO", cantidad: 25, motivo: "Compra al proveedor" });
  expect(ok.status()).toBe(201);
  expect(await ok.json()).toMatchObject({ unidadVenta: "MANOJO", stockFisico: 25, stockDisponible: 25 });
  expect((await request.patch(`${API}/api/v1/productos/${id}/estado`, { headers: h(AUTH_COMERCIANTE), data: { accion: "PUBLICAR" } })).ok()).toBe(true);
  await carritoVacio(request);
  expect((await agregar(request, id, 1.5)).status()).toBe(400);
  expect((await agregar(request, id, 5)).status()).toBe(201);
  const pedido = (await (await pedir(request, "manojo")).json()) as Pedido;
  expect(pedido.total).toBe("7.50");
  expect(await existencias(request, id)).toMatchObject({ stockFisico: 25, stockReservado: 5, stockDisponible: 20 });
  expect((await request.post(`${API}/api/v1/pedidos/${pedido.id}/cancelacion`, { headers: h(AUTH_CLIENTE) })).status()).toBe(201);
  expect(await existencias(request, id)).toMatchObject({ stockReservado: 0, stockDisponible: 25 });

  // En pantalla: Culantro muestra manojos y el campo dice «Cantidad en manojos».
  await iniciarSesion(context, AUTH_COMERCIANTE);
  await page.goto(`/panel/productos/${id}`);
  const inv = page.getByRole("region", { name: "Inventario" });
  await expect(inv.getByTestId("existencias-Disponible")).toHaveText("25 manojos");
  await inv.getByLabel("Cantidad en manojos").fill("1.5");
  await inv.getByRole("button", { name: "Registrar ingreso" }).click();
  await expect(inv.getByRole("alert")).toContainText("no admite decimales");
  await inv.getByLabel("Cantidad en manojos").fill("5");
  await inv.getByRole("button", { name: "Registrar ingreso" }).click();
  await expect(inv.getByTestId("existencias-Disponible")).toHaveText("30 manojos");
  await page.screenshot({ path: `${CAPTURAS}/07-inventario-manojos-${info.project.name}.png`, fullPage: true });
});

test("8 · el cliente compra por kilogramo desde el detalle: decimales y botones de un cuarto", async ({ page, context, request }, info) => {
  const id = estado.kilo!;
  // Hay existencias y está publicado para esta prueba.
  await request.patch(`${API}/api/v1/productos/${id}/estado`, { headers: h(AUTH_COMERCIANTE), data: { accion: "PUBLICAR" } });
  const e = await existencias(request, id);
  if (e.stockDisponible < 5) expect((await movimiento(request, id, { tipo: "INGRESO", cantidad: 5, motivo: "Prueba automática" })).status()).toBe(201);
  await carritoVacio(request);
  await iniciarSesion(context, AUTH_CLIENTE);
  await page.goto(`/catalogo/${id}`);
  const campo = page.getByLabel("Cantidad", { exact: true });
  await expect(page.getByText(/puede usar decimales/)).toBeVisible();
  await campo.fill("1");
  await page.getByRole("button", { name: "Aumentar cantidad" }).click();
  await expect(campo).toHaveValue("1.25");
  await campo.fill("1,5");
  await page.getByRole("button", { name: "Agregar al carrito" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Agregado al carrito" })).toContainText("S/ 12.75");
  await page.screenshot({ path: `${CAPTURAS}/08-detalle-cliente-${info.project.name}.png`, fullPage: true });
  await page.goto("/carrito");
  await expect(page.getByLabel(`Cantidad de ${estado.nombreKilo}`)).toHaveValue("1.5");
  await page.getByRole("button", { name: `Sumar 0.25 kg a ${estado.nombreKilo}` }).click();
  await expect(page.getByLabel(`Cantidad de ${estado.nombreKilo}`)).toHaveValue("1.75");
  await expect(page.locator("[data-subtotal-linea]").first()).toHaveText("S/ 14.88"); // 8.50 × 1.75 = 14.875 → 14.88
  await page.screenshot({ path: `${CAPTURAS}/08-carrito-${info.project.name}.png`, fullPage: true });
  await carritoVacio(request);
});

test("9 · otro comerciante, el cliente y la lectura del administrador respetan los permisos (403)", async ({ request }) => {
  const id = estado.kilo!;
  const antes = await existencias(request, id);
  // El cliente no gestiona inventario.
  expect((await movimiento(request, id, { tipo: "INGRESO", cantidad: 1 }, AUTH_CLIENTE)).status()).toBe(403);
  // Otro comerciante (otro puesto) no ve ni modifica el inventario de este producto.
  const { AUTH_ADMIN } = await import("./sesion");
  expect((await movimiento(request, id, { tipo: "INGRESO", cantidad: 1 }, AUTH_ADMIN)).status()).toBe(403); // el administrador solo consulta
  expect((await request.get(`${API}/api/v1/inventario/productos/${id}`, { headers: h(AUTH_ADMIN) })).status()).toBe(200);
  const papa = (await (await request.get(`${API}/api/v1/catalogo/productos?q=papa`)).json()) as { datos: { id: string }[] };
  expect((await movimiento(request, papa.datos[0]!.id, { tipo: "INGRESO", cantidad: 1 })).status()).toBe(403); // comerciante de DEMO-A1 sobre producto de otro puesto
  expect((await existencias(request, id)).stockFisico).toBe(antes.stockFisico);
});
