import { type APIRequestContext, expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { AUTH_ADMIN, AUTH_CLIENTE, AUTH_COMERCIANTE, firmarToken, iniciarSesion } from "./sesion";

/**
 * Ofertas y promociones con la API y PostgreSQL REALES sobre la base AISLADA (playwright.aislada.config.ts), en escritorio y móvil.
 * El comerciante pone un precio de oferta en pocos clics desde su lista de productos, un regalo y un descuento en otro producto desde la
 * página del producto; el público las ve (inicio, ofertas, catálogo y detalle) con el precio normal tachado; el cliente paga lo que ve:
 * el pedido guarda el precio de lista, la promoción y los regalos, reserva el stock de los regalos, y cancelar o entregar se comporta
 * como siempre. Los productos de la prueba se rotulan «E2E» y quedan sin promoción, ocultos y sin existencias.
 */
const API = process.env.E2E_API ?? "http://localhost:3120";
const h = (sub: string) => ({ Authorization: `Bearer ${firmarToken(sub)}` });
const sufijo = Date.now().toString(36).slice(-5).toUpperCase();
const CAPTURAS = process.env.CAPTURAS_OFERTAS ?? "test-results/aislada/capturas-ofertas";

type Existencias = { stockFisico: number; stockReservado: number; stockDisponible: number };
type Item = { productoId: string; nombre: string; cantidad: number; subtotal: string; precioUnitario: string; precioLista: string | null; promocion: string | null; esRegalo: boolean };
type Carrito = { total: string; puestos: { items: Item[] }[] };
type LineaPedido = { productoId: string; cantidad: number; precioUnitario: string; subtotal: string; precioLista: string | null; promocion: string | null; regalo: boolean };
type Pedido = { id: string; total: string; subpedidos: { id: string; subtotal: string; lineas: LineaPedido[] }[] };

const e: { palta?: string; mango?: string; nombrePalta: string; nombreMango: string } = { nombrePalta: "", nombreMango: "" };

const existencias = async (request: APIRequestContext, id: string): Promise<Existencias> => (await request.get(`${API}/api/v1/inventario/productos/${id}`, { headers: h(AUTH_COMERCIANTE) })).json();
const carritoVacio = (request: APIRequestContext) => request.delete(`${API}/api/v1/carrito`, { headers: h(AUTH_CLIENTE) });
const agregar = (request: APIRequestContext, productoId: string, cantidad: number) => request.post(`${API}/api/v1/carrito/items`, { headers: h(AUTH_CLIENTE), data: { productoId, cantidad } });
const verCarrito = async (request: APIRequestContext) => (await (await request.get(`${API}/api/v1/carrito`, { headers: h(AUTH_CLIENTE) })).json()) as Carrito;
const pedir = (request: APIRequestContext, k: string) => request.post(`${API}/api/v1/pedidos`, { headers: h(AUTH_CLIENTE), data: { claveIdempotencia: `e2e:of:${sufijo}:${k}:${Date.now()}` } });
const cancelar = (request: APIRequestContext, id: string) => request.post(`${API}/api/v1/pedidos/${id}/cancelacion`, { headers: h(AUTH_CLIENTE) });
const promo = (request: APIRequestContext, id: string, data: object, sub = AUTH_COMERCIANTE) => request.put(`${API}/api/v1/productos/${id}/promocion`, { headers: h(sub), data });
const categoria = async (request: APIRequestContext, nombre: string) => ((await (await request.get(`${API}/api/v1/categorias`)).json()) as { id: string; nombre: string }[]).find((c) => c.nombre === nombre)!.id;

async function crearProducto(request: APIRequestContext, nombre: string, precio: string, stock: number) {
  const puesto = ((await (await request.get(`${API}/api/v1/puestos`, { headers: h(AUTH_COMERCIANTE) })).json()) as { id: string }[])[0]!.id;
  const r = await request.post(`${API}/api/v1/productos`, { headers: h(AUTH_COMERCIANTE), data: { puestoId: puesto, categoriaId: await categoria(request, "Frutas"), nombre, precio, unidadVenta: "KILOGRAMO" } });
  expect(r.status(), await r.text()).toBe(201);
  const id = ((await r.json()) as { id: string }).id;
  expect((await request.patch(`${API}/api/v1/productos/${id}/estado`, { headers: h(AUTH_COMERCIANTE), data: { accion: "PUBLICAR" } })).ok()).toBe(true);
  expect((await request.post(`${API}/api/v1/inventario/productos/${id}/movimientos`, { headers: h(AUTH_COMERCIANTE), data: { tipo: "INGRESO", cantidad: stock, motivo: "Prueba automática" } })).status()).toBe(201);
  return id;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ request }, info) => {
  const marca = `${sufijo}${info.project.name === "movil" ? "M" : "D"}`;
  e.nombrePalta = `E2E Palta oferta ${marca}`;
  e.nombreMango = `E2E Mango regalo ${marca}`;
  mkdirSync(CAPTURAS, { recursive: true });
  e.palta = await crearProducto(request, e.nombrePalta, "8.50", 50);
  e.mango = await crearProducto(request, e.nombreMango, "6.00", 50);
});

test.afterAll(async ({ request }) => {
  await carritoVacio(request);
  const pedidos = (await (await request.get(`${API}/api/v1/pedidos?limite=50`, { headers: h(AUTH_CLIENTE) })).json()) as { datos: { id: string; estadoGeneral: string }[] };
  for (const p of pedidos.datos) if (["ESPERANDO_PAGO", "MIXTO"].includes(p.estadoGeneral)) await cancelar(request, p.id);
  for (const id of [e.palta, e.mango]) {
    if (!id) continue;
    await request.delete(`${API}/api/v1/productos/${id}/promocion`, { headers: h(AUTH_COMERCIANTE) });
    const x = await existencias(request, id);
    if (x.stockDisponible > 0) await request.post(`${API}/api/v1/inventario/productos/${id}/movimientos`, { headers: h(AUTH_COMERCIANTE), data: { tipo: "AJUSTE", cantidad: -x.stockDisponible, motivo: "Prueba automática: dejar sin existencias" } });
    await request.patch(`${API}/api/v1/productos/${id}/estado`, { headers: h(AUTH_COMERCIANTE), data: { accion: "DESACTIVAR" } });
  }
});

test("1 · desde «Mis productos»: Poner en oferta, escribir el precio y subir (tres pasos)", async ({ page, context }, info) => {
  await iniciarSesion(context, AUTH_COMERCIANTE);
  await page.goto("/panel/productos");
  const fila = page.getByRole("listitem").filter({ hasText: e.nombrePalta });
  await fila.getByRole("button", { name: "Poner en oferta" }).click(); // 1
  await fila.getByLabel("Precio de oferta (S/)").fill("6.90"); // 2
  await page.screenshot({ path: `${CAPTURAS}/01-poner-oferta-${info.project.name}.png`, fullPage: true });
  await fila.getByRole("button", { name: "Poner oferta" }).click(); // 3
  await expect(fila.getByTestId("oferta-rapida")).toContainText("Oferta: S/ 6.90");
  await page.screenshot({ path: `${CAPTURAS}/01-oferta-puesta-${info.project.name}.png`, fullPage: true });
  await page.reload();
  await expect(page.getByRole("listitem").filter({ hasText: e.nombrePalta }).getByTestId("oferta-rapida")).toContainText("Oferta: S/ 6.90"); // se conserva
  // Un precio que no rebaja se explica y no se guarda.
  const otra = page.getByRole("listitem").filter({ hasText: e.nombreMango });
  await otra.getByRole("button", { name: "Poner en oferta" }).click();
  await otra.getByLabel("Precio de oferta (S/)").fill("6.00");
  await otra.getByRole("button", { name: "Poner oferta" }).click();
  await expect(otra.getByRole("alert")).toContainText("menor que el precio actual");
});

test("2 · el público ve el precio normal tachado y el de oferta debajo (inicio, ofertas, catálogo y detalle)", async ({ page, request, baseURL }, info) => {
  const api = (await (await request.get(`${API}/api/v1/catalogo/productos?enOferta=true&limite=50`)).json()) as { datos: { nombre: string; precio: string; oferta?: { precioOferta: string; porcentajeAhorro: number } }[] };
  expect(api.datos.find((p) => p.nombre === e.nombrePalta)).toMatchObject({ precio: "8.50", oferta: { precioOferta: "6.90", porcentajeAhorro: 19 } });
  expect(api.datos.some((p) => p.nombre === e.nombreMango)).toBe(false);

  const tarjeta = (pagina: typeof page) => pagina.locator("article").filter({ hasText: e.nombrePalta });
  await page.goto(`${baseURL}/ofertas`);
  const enOfertas = page.getByTestId("ofertas-vigentes").locator("article").filter({ hasText: e.nombrePalta });
  await expect(enOfertas.locator("[data-precio-original]")).toHaveText("S/ 8.50 / kg");
  await expect(enOfertas.locator("[data-precio-oferta]")).toHaveText("S/ 6.90");
  await expect(enOfertas).toContainText("-19 %");
  await page.screenshot({ path: `${CAPTURAS}/02-ofertas-${info.project.name}.png`, fullPage: true });

  await page.goto(`${baseURL}/`);
  await expect(page.getByTestId("ofertas-inicio")).toBeVisible();
  await expect(page.getByTestId("ofertas-inicio").locator("article").filter({ hasText: e.nombrePalta }).locator("[data-precio-oferta]")).toHaveText("S/ 6.90");
  await page.screenshot({ path: `${CAPTURAS}/02-inicio-${info.project.name}.png`, clip: { x: 0, y: 700, width: info.project.use.viewport!.width, height: 900 } });

  await page.goto(`${baseURL}/catalogo?q=${encodeURIComponent(e.nombrePalta)}`);
  await expect(tarjeta(page).locator("[data-precio-original]")).toBeVisible();
  await tarjeta(page).getByRole("link").first().click();
  await expect(page.getByRole("heading", { level: 1, name: e.nombrePalta })).toBeVisible();
  await expect(page.locator("[data-precio-original]").first()).toHaveText("S/ 8.50 / kg");
  await expect(page.locator("[data-precio-oferta]").first()).toHaveText("S/ 6.90");
  await page.screenshot({ path: `${CAPTURAS}/02-detalle-${info.project.name}.png`, fullPage: true });
});

test("3 · el cliente paga lo que ve: 2 kg a S/ 6.90 = S/ 13.80; el pedido guarda el precio de lista y la promoción; cancelar libera", async ({ request }) => {
  const id = e.palta!;
  await carritoVacio(request);
  expect((await agregar(request, id, 2)).status()).toBe(201);
  const c = await verCarrito(request);
  expect(c.puestos[0]!.items[0]).toMatchObject({ precioUnitario: "6.90", precioLista: "8.50", promocion: "Oferta", subtotal: "13.80", esRegalo: false });
  expect(c.total).toBe("13.80");
  const r = await pedir(request, "oferta");
  expect(r.status(), await r.text()).toBe(201);
  const pedido = (await r.json()) as Pedido;
  expect(pedido.total).toBe("13.80");
  expect(pedido.subpedidos[0]!.lineas[0]).toMatchObject({ cantidad: 2, precioUnitario: "6.90", precioLista: "8.50", promocion: "Oferta", subtotal: "13.80", regalo: false });
  expect(await existencias(request, id)).toMatchObject({ stockFisico: 50, stockReservado: 2 });
  // Si luego cambia el precio o se quita la oferta, el pedido conserva lo acordado.
  expect((await request.delete(`${API}/api/v1/productos/${id}/promocion`, { headers: h(AUTH_COMERCIANTE) })).status()).toBe(200);
  const igual = (await (await request.get(`${API}/api/v1/pedidos/${pedido.id}`, { headers: h(AUTH_CLIENTE) })).json()) as Pedido;
  expect(igual.subpedidos[0]!.lineas[0]).toMatchObject({ precioUnitario: "6.90", precioLista: "8.50" });
  expect((await cancelar(request, pedido.id)).status()).toBe(201);
  expect(await existencias(request, id)).toMatchObject({ stockReservado: 0, stockDisponible: 50 });
});

test("4 · regalo por compra desde la página del producto: lleva 2 kg, 1 kg de otro producto gratis; reserva, cancela y entrega", async ({ page, context, request }, info) => {
  const palta = e.palta!;
  const mango = e.mango!;
  await iniciarSesion(context, AUTH_COMERCIANTE);
  await page.goto(`/panel/productos/${palta}`);
  const sec = page.getByRole("region", { name: "Oferta" });
  await sec.getByRole("button", { name: "Poner en oferta" }).click();
  await sec.getByRole("radio", { name: /Regalo por su compra/ }).check();
  await sec.getByLabel(/^Si el cliente lleva \(/).fill("2");
  await sec.getByLabel("Se lleva gratis").selectOption({ label: e.nombreMango });
  await sec.getByLabel(/Cantidad de regalo/).fill("1");
  await expect(sec.getByTestId("vista-oferta")).toContainText(`Lleva 2 kg y llévate 1 kg de ${e.nombreMango} gratis`);
  await page.screenshot({ path: `${CAPTURAS}/04-oferta-regalo-${info.project.name}.png`, fullPage: true });
  await sec.getByRole("button", { name: "Guardar oferta" }).click();
  await expect(sec.getByTestId("oferta-actual")).toContainText("llévate 1 kg");

  // El cliente la ve en el catálogo y en el carrito (línea sin costo).
  await carritoVacio(request);
  expect((await agregar(request, palta, 3)).status()).toBe(201); // 3 kg: un solo múltiplo de 2
  const c = await verCarrito(request);
  const items = c.puestos.flatMap((p) => p.items);
  expect(items.find((i) => i.esRegalo)).toMatchObject({ productoId: mango, cantidad: 1, subtotal: "0.00", precioLista: "6.00", promocion: `Regalo por tu compra de ${e.nombrePalta}` });
  expect(c.total).toBe("25.50"); // 3 × 8.50; el regalo no suma
  await context.clearCookies();
  await iniciarSesion(context, AUTH_CLIENTE);
  await page.goto("/carrito");
  const regalo = page.locator("[data-regalo]");
  await expect(regalo).toContainText(e.nombreMango);
  await expect(regalo).toContainText("Gratis");
  await page.screenshot({ path: `${CAPTURAS}/04-carrito-regalo-${info.project.name}.png`, fullPage: true });

  // Pedido: el regalo es una línea sin costo y se reserva su stock; cancelar lo libera.
  const r = await pedir(request, "regalo");
  expect(r.status(), await r.text()).toBe(201);
  const pedido = (await r.json()) as Pedido;
  expect(pedido.total).toBe("25.50");
  const lineas = pedido.subpedidos[0]!.lineas;
  expect(lineas.find((l) => l.regalo)).toMatchObject({ productoId: mango, cantidad: 1, precioUnitario: "0.00", subtotal: "0.00", precioLista: "6.00" });
  expect(await existencias(request, mango)).toMatchObject({ stockReservado: 1 });
  expect((await cancelar(request, pedido.id)).status()).toBe(201);
  expect(await existencias(request, mango)).toMatchObject({ stockReservado: 0 });

  // Entregar descuenta lo comprado y lo regalado.
  await carritoVacio(request);
  expect((await agregar(request, palta, 2)).status()).toBe(201);
  const entrega = (await (await pedir(request, "entrega")).json()) as Pedido;
  for (const estado of ["EN_PREPARACION", "LISTO_PARA_RETIRO", "ENTREGADO"]) {
    const x = await request.patch(`${API}/api/v1/subpedidos/${entrega.subpedidos[0]!.id}/estado`, { headers: h(AUTH_COMERCIANTE), data: { estado } });
    expect(x.status(), `${estado}: ${await x.text()}`).toBe(200);
  }
  expect(await existencias(request, palta)).toMatchObject({ stockFisico: 48, stockReservado: 0 });
  expect(await existencias(request, mango)).toMatchObject({ stockFisico: 49, stockReservado: 0 });
});

test("5 · descuento en otro producto: al llevar 3 kg, el otro producto tiene 20 %; sin llegar al mínimo no hay descuento", async ({ request }) => {
  const palta = e.palta!;
  const mango = e.mango!;
  expect((await promo(request, palta, { tipo: "DESCUENTO_OTRO", compraMinima: 3, productoBeneficioId: mango, porcentajeDescuento: 20 })).status()).toBe(200);
  await carritoVacio(request);
  expect((await agregar(request, palta, 2)).status()).toBe(201);
  expect((await agregar(request, mango, 2)).status()).toBe(201);
  let c = await verCarrito(request);
  expect(c.puestos.flatMap((p) => p.items).find((i) => i.productoId === mango)).toMatchObject({ precioUnitario: "6.00", precioLista: null });
  expect(c.total).toBe("29.00"); // 2 × 8.50 + 2 × 6.00
  expect((await agregar(request, palta, 1)).status()).toBe(201); // ahora 3 kg
  c = await verCarrito(request);
  expect(c.puestos.flatMap((p) => p.items).find((i) => i.productoId === mango)).toMatchObject({ precioUnitario: "4.80", precioLista: "6.00", promocion: `20 % de descuento por tu compra de ${e.nombrePalta}`, subtotal: "9.60" });
  expect(c.total).toBe("35.10"); // 3 × 8.50 + 2 × 4.80
  const r = await pedir(request, "descuento");
  expect(r.status(), await r.text()).toBe(201);
  const pedido = (await r.json()) as Pedido;
  expect(pedido.total).toBe("35.10");
  expect(pedido.subpedidos[0]!.lineas.find((l) => l.productoId === mango)).toMatchObject({ precioUnitario: "4.80", precioLista: "6.00", subtotal: "9.60" });
  expect((await cancelar(request, pedido.id)).status()).toBe(201);
  await carritoVacio(request);
});

test("6 · permisos: otro usuario no pone ni quita ofertas ajenas; cliente y administrador, 403; quitar desde la lista deja el precio normal", async ({ page, context, request, baseURL }) => {
  const palta = e.palta!;
  for (const sub of [AUTH_CLIENTE, AUTH_ADMIN]) {
    expect((await promo(request, palta, { tipo: "PRECIO_OFERTA", precioOferta: "1.00" }, sub)).status()).toBe(403);
    expect((await request.delete(`${API}/api/v1/productos/${palta}/promocion`, { headers: h(sub) })).status()).toBe(403);
  }
  // Un regalo de un producto de otro puesto se rechaza.
  const papa = ((await (await request.get(`${API}/api/v1/catalogo/productos?q=papa`)).json()) as { datos: { id: string }[] }).datos[0]!.id;
  expect((await promo(request, palta, { tipo: "REGALO", compraMinima: 2, productoBeneficioId: papa, cantidadRegalo: 1 })).status()).toBe(400);
  // El descuento va de 1 a 90 %, y el precio de oferta debe rebajar.
  expect((await promo(request, palta, { tipo: "DESCUENTO_OTRO", compraMinima: 3, productoBeneficioId: e.mango, porcentajeDescuento: 95 })).status()).toBe(400);
  expect((await promo(request, palta, { tipo: "PRECIO_OFERTA", precioOferta: "8.50" })).status()).toBe(400);

  await iniciarSesion(context, AUTH_COMERCIANTE);
  expect((await promo(request, palta, { tipo: "PRECIO_OFERTA", precioOferta: "6.90" })).status()).toBe(200);
  await page.goto("/panel/productos");
  const fila = page.getByRole("listitem").filter({ hasText: e.nombrePalta });
  await fila.getByRole("button", { name: "Quitar oferta" }).click();
  await expect(fila.getByRole("button", { name: "Poner en oferta" })).toBeVisible();
  await page.goto(`${baseURL}/catalogo?q=${encodeURIComponent(e.nombrePalta)}`);
  const tarjeta = page.locator("article").filter({ hasText: e.nombrePalta });
  await expect(tarjeta).toBeVisible();
  await expect(tarjeta.locator("[data-precio-original]")).toHaveCount(0);
  await expect(tarjeta.locator("[data-precio]")).toContainText("S/ 8.50");
});
