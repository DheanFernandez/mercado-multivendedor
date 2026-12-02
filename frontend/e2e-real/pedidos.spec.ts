import { type APIRequestContext, expect, test } from "@playwright/test";
import { AUTH_ADMIN, AUTH_CLIENTE, AUTH_COMERCIANTE, AUTH_TRABAJADOR, firmarToken, iniciarSesion } from "./sesion";

/**
 * Checkout y pedidos con la API y PostgreSQL REALES (`mercado_dev`), sin red simulada. Recojo en el puesto y pago
 * presencial: ningún paso registra un pago antes de que el puesto marque ENTREGADO.
 *
 * Datos: «Palta fuerte» es del puesto DEMO-A1 (comerciante y trabajador locales); «Papa» es de otro puesto. Los pedidos
 * son inmutables y quedan registrados; el stock y los precios se dejan como estaban (cancelaciones, ingresos y
 * restauración de precio).
 */
const API = "http://localhost:3120";
const h = (sub: string) => ({ Authorization: `Bearer ${firmarToken(sub)}` });
const centimos = (s: string) => Math.round(Number(s) * 100);
type Existencias = { stockFisico: number; stockReservado: number; stockDisponible: number };
type Pedido = { id: string; codigo: string; total: string; estadoGeneral: string; subpedidos: { id: string; puesto: { id: string; codigo: string }; estado: string; pago: string; subtotal: string; lineas: { productoId: string; cantidad: number; precioUnitario: string; subtotal: string }[] }[] };

async function producto(request: APIRequestContext, q: string) {
  const r = await (await request.get(`${API}/api/v1/catalogo/productos?q=${encodeURIComponent(q)}`)).json();
  return r.datos[0] as { id: string; nombre: string; precio: string; puesto: { id: string; codigo: string } };
}
const existencias = async (request: APIRequestContext, productoId: string): Promise<Existencias> =>
  (await request.get(`${API}/api/v1/inventario/productos/${productoId}`, { headers: h(AUTH_ADMIN) })).json();

async function carritoCon(request: APIRequestContext, items: { productoId: string; cantidad: number }[]) {
  await request.delete(`${API}/api/v1/carrito`, { headers: h(AUTH_CLIENTE) });
  for (const i of items) expect((await request.post(`${API}/api/v1/carrito/items`, { headers: h(AUTH_CLIENTE), data: i })).ok()).toBe(true);
  return (await request.get(`${API}/api/v1/carrito`, { headers: h(AUTH_CLIENTE) })).json() as Promise<{ total: string }>;
}
const crear = (request: APIRequestContext, clave: string, totalEsperado?: string) =>
  request.post(`${API}/api/v1/pedidos`, { headers: h(AUTH_CLIENTE), data: { claveIdempotencia: clave, ...(totalEsperado ? { totalEsperado } : {}) } });
const clave = (n: string) => `e2e:${n}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;

/** Total = Σ subtotales de puesto = Σ líneas (precio × cantidad), en céntimos exactos. */
function comprobarImportes(p: Pedido) {
  let total = 0;
  for (const s of p.subpedidos) {
    const lineas = s.lineas.reduce((n, l) => {
      expect(centimos(l.subtotal)).toBe(centimos(l.precioUnitario) * l.cantidad);
      return n + centimos(l.subtotal);
    }, 0);
    expect(centimos(s.subtotal)).toBe(lineas);
    total += lineas;
  }
  expect(centimos(p.total)).toBe(total);
}

test.describe.configure({ mode: "serial" });

/**
 * Estado inicial: si una ejecución anterior falló a mitad, pudo dejar pedidos pendientes del cliente de prueba con stock
 * reservado. Se cancelan (libera sus reservas) para que cada prueba compare existencias desde un punto limpio.
 */
test.beforeAll(async ({ request }) => {
  for (let pagina = 1; pagina <= 20; pagina++) {
    const r = await (await request.get(`${API}/api/v1/pedidos?pagina=${pagina}&limite=50`, { headers: h(AUTH_CLIENTE) })).json();
    for (const p of r.datos as { id: string; estadoGeneral: string }[]) {
      if (["ESPERANDO_PAGO", "MIXTO"].includes(p.estadoGeneral)) await request.post(`${API}/api/v1/pedidos/${p.id}/cancelacion`, { headers: h(AUTH_CLIENTE) });
    }
    if (pagina >= r.totalPaginas) break;
  }
  await request.delete(`${API}/api/v1/carrito`, { headers: h(AUTH_CLIENTE) });
});

test("sin sesión: el checkout lleva al acceso y la API responde 401", async ({ page, request }) => {
  await page.goto("/checkout");
  await expect(page).toHaveURL(/\/login/);
  expect((await request.post(`${API}/api/v1/pedidos`, { data: { claveIdempotencia: "anonimo-1" } })).status()).toBe(401);
  expect((await request.get(`${API}/api/v1/subpedidos`)).status()).toBe(401);
});

test("compra de varios puestos por la interfaz: carrito → checkout → pedido con código, reservas y carrito vacío", async ({ page, context, request }) => {
  const palta = await producto(request, "palta");
  const papa = await producto(request, "papa");
  expect(palta.puesto.id).not.toBe(papa.puesto.id);
  const antesPalta = await existencias(request, palta.id);
  const antesPapa = await existencias(request, papa.id);
  const carrito = await carritoCon(request, [{ productoId: palta.id, cantidad: 2 }, { productoId: papa.id, cantidad: 1 }]);

  await iniciarSesion(context, AUTH_CLIENTE);
  await page.goto("/carrito");
  await page.getByRole("link", { name: "Continuar con el pedido" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Confirmar pedido" })).toBeVisible();
  await expect(page.getByRole("radio", { name: /Recojo en cada puesto/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /Pago presencial al recoger/ })).toBeChecked();
  await expect(page.getByRole("complementary", { name: "Total del pedido" })).toContainText(`S/ ${carrito.total}`);
  await page.getByRole("button", { name: "Confirmar pedido" }).click();

  await expect(page).toHaveURL(/\/pedidos\/[0-9a-f-]{36}\?nuevo=1$/);
  await expect(page.getByRole("heading", { level: 1, name: "Pedido confirmado" })).toBeVisible();
  await expect(page.getByText("Todavía no está pagado")).toBeVisible();
  const codigo = await page.getByRole("region", { name: "Código del pedido" }).locator("p.font-mono").textContent();
  expect(codigo).toMatch(/^PED-[0-9A-HJKMNP-TV-Z]{8}$/);
  await expect(page.getByRole("article")).toHaveCount(2);

  // Integridad en la base: importes exactos, stock reservado por puesto y carrito vacío.
  const id = page.url().match(/pedidos\/([0-9a-f-]{36})/)![1]!;
  const pedido: Pedido = await (await request.get(`${API}/api/v1/pedidos/${id}`, { headers: h(AUTH_CLIENTE) })).json();
  expect(pedido.codigo).toBe(codigo);
  expect(pedido.total).toBe(carrito.total);
  expect(pedido.subpedidos.every((s) => s.estado === "ESPERANDO_PAGO" && s.pago === "PENDIENTE_EN_PUESTO")).toBe(true);
  comprobarImportes(pedido);
  expect((await existencias(request, palta.id)).stockReservado).toBe(antesPalta.stockReservado + 2);
  expect((await existencias(request, papa.id)).stockReservado).toBe(antesPapa.stockReservado + 1);
  expect((await (await request.get(`${API}/api/v1/carrito`, { headers: h(AUTH_CLIENTE) })).json()).puestos).toEqual([]);

  // El historial del comprador lo muestra.
  await page.goto("/pedidos");
  await expect(page.getByRole("link", { name: new RegExp(codigo!) })).toBeVisible();

  // Limpieza: cancelar libera ambas reservas.
  const cancelado: Pedido = await (await request.post(`${API}/api/v1/pedidos/${id}/cancelacion`, { headers: h(AUTH_CLIENTE) })).json();
  expect(cancelado.subpedidos.every((s) => s.estado === "CANCELADO")).toBe(true);
  expect(await existencias(request, palta.id)).toEqual(antesPalta);
  expect(await existencias(request, papa.id)).toEqual(antesPapa);
});

test("el puesto gestiona SOLO su parte: preparar, listo y entregar y cobrar; la venta descuenta el stock", async ({ page, context, request }) => {
  const palta = await producto(request, "palta");
  const papa = await producto(request, "papa");
  const antes = await existencias(request, palta.id);
  await carritoCon(request, [{ productoId: palta.id, cantidad: 3 }, { productoId: papa.id, cantidad: 1 }]);
  const pedido: Pedido = await (await crear(request, clave("gestion"))).json();
  const parteA = pedido.subpedidos.find((s) => s.puesto.id === palta.puesto.id)!;
  const parteOtro = pedido.subpedidos.find((s) => s.puesto.id !== palta.puesto.id)!;

  // Aislamiento: el comerciante de DEMO-A1 no ve ni modifica la parte de otro puesto.
  const recibidos = await (await request.get(`${API}/api/v1/subpedidos?estado=ACTIVOS&limite=50`, { headers: h(AUTH_COMERCIANTE) })).json();
  expect(recibidos.datos.every((s: { puesto: { id: string } }) => s.puesto.id === palta.puesto.id)).toBe(true);
  expect(recibidos.datos.some((s: { id: string }) => s.id === parteOtro.id)).toBe(false);
  expect((await request.patch(`${API}/api/v1/subpedidos/${parteOtro.id}/estado`, { headers: h(AUTH_COMERCIANTE), data: { estado: "EN_PREPARACION" } })).status()).toBe(403);
  // El trabajador asignado prepara pero no cancela; el administrador solo consulta; el cliente no gestiona.
  expect((await request.patch(`${API}/api/v1/subpedidos/${parteA.id}/estado`, { headers: h(AUTH_TRABAJADOR), data: { estado: "CANCELADO" } })).status()).toBe(403);
  expect((await request.patch(`${API}/api/v1/subpedidos/${parteA.id}/estado`, { headers: h(AUTH_ADMIN), data: { estado: "EN_PREPARACION" } })).status()).toBe(403);
  expect((await request.patch(`${API}/api/v1/subpedidos/${parteA.id}/estado`, { headers: h(AUTH_CLIENTE), data: { estado: "EN_PREPARACION" } })).status()).toBe(403);
  // No se saltan etapas.
  expect((await request.patch(`${API}/api/v1/subpedidos/${parteA.id}/estado`, { headers: h(AUTH_COMERCIANTE), data: { estado: "ENTREGADO" } })).status()).toBe(409);

  await iniciarSesion(context, AUTH_COMERCIANTE);
  await page.goto("/panel/pedidos");
  const tarjeta = page.getByRole("article", { name: `Pedido ${pedido.codigo}` });
  await expect(tarjeta).toContainText("Palta fuerte");
  await expect(tarjeta).not.toContainText(papa.nombre);
  await tarjeta.getByRole("button", { name: "Empezar a preparar" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Pedido ${pedido.codigo} actualizado.` })).toBeVisible();
  await tarjeta.getByRole("button", { name: "Marcar listo para recoger" }).click();
  await expect(tarjeta.getByText("Listo para recoger")).toBeVisible();
  await tarjeta.getByRole("button", { name: `Entregar y cobrar S/ ${parteA.subtotal}` }).click();
  await tarjeta.getByRole("button", { name: "Confirmar" }).click();
  await expect(page.getByRole("status").filter({ hasText: `entregado y cobrado (S/ ${parteA.subtotal})` })).toBeVisible();

  // Venta efectiva: físico −3 y reservado vuelve a su valor; el cliente ve su parte cobrada y la otra pendiente.
  const despues = await existencias(request, palta.id);
  expect(despues.stockFisico).toBe(antes.stockFisico - 3);
  expect(despues.stockReservado).toBe(antes.stockReservado);
  const visto: Pedido = await (await request.get(`${API}/api/v1/pedidos/${pedido.id}`, { headers: h(AUTH_CLIENTE) })).json();
  expect(visto.subpedidos.find((s) => s.id === parteA.id)).toMatchObject({ estado: "ENTREGADO", pago: "COBRADO_EN_PUESTO" });
  expect(visto.subpedidos.find((s) => s.id === parteOtro.id)).toMatchObject({ estado: "ESPERANDO_PAGO", pago: "PENDIENTE_EN_PUESTO" });
  expect(visto.estadoGeneral).toBe("MIXTO");
  // Una entrega no se repite ni se revierte.
  expect((await request.patch(`${API}/api/v1/subpedidos/${parteA.id}/estado`, { headers: h(AUTH_COMERCIANTE), data: { estado: "CANCELADO" } })).status()).toBe(409);

  // Limpieza: el cliente cancela lo pendiente y el comerciante repone las 3 unidades vendidas.
  await request.post(`${API}/api/v1/pedidos/${pedido.id}/cancelacion`, { headers: h(AUTH_CLIENTE) });
  await request.post(`${API}/api/v1/inventario/productos/${palta.id}/movimientos`, { headers: h(AUTH_COMERCIANTE), data: { tipo: "INGRESO", cantidad: 3, motivo: "Reposición de la prueba automática de pedidos" } });
  expect(await existencias(request, palta.id)).toEqual(antes);
});

test("stock insuficiente al confirmar: 409, sin pedido, sin reservas y con el carrito intacto", async ({ request }) => {
  const palta = await producto(request, "palta");
  const antes = await existencias(request, palta.id);
  await carritoCon(request, [{ productoId: palta.id, cantidad: 2 }]);
  // Otro proceso deja solo 1 unidad disponible.
  const quitar = antes.stockDisponible - 1;
  await request.post(`${API}/api/v1/inventario/productos/${palta.id}/movimientos`, { headers: h(AUTH_COMERCIANTE), data: { tipo: "AJUSTE", cantidad: -quitar, motivo: "Prueba automática: stock insuficiente" } });
  const previos = (await (await request.get(`${API}/api/v1/pedidos?limite=1`, { headers: h(AUTH_CLIENTE) })).json()).total;
  try {
    const r = await crear(request, clave("sin-stock"));
    expect(r.status()).toBe(409);
    expect((await r.json()).mensaje).toMatch(/stock/i);
    expect((await (await request.get(`${API}/api/v1/pedidos?limite=1`, { headers: h(AUTH_CLIENTE) })).json()).total).toBe(previos);
    expect((await existencias(request, palta.id)).stockReservado).toBe(antes.stockReservado);
    const carrito = await (await request.get(`${API}/api/v1/carrito`, { headers: h(AUTH_CLIENTE) })).json();
    expect(carrito.puestos[0].items[0]).toMatchObject({ productoId: palta.id, cantidad: 2 });
  } finally {
    await request.post(`${API}/api/v1/inventario/productos/${palta.id}/movimientos`, { headers: h(AUTH_COMERCIANTE), data: { tipo: "INGRESO", cantidad: quitar, motivo: "Reposición de la prueba automática" } });
    await request.delete(`${API}/api/v1/carrito`, { headers: h(AUTH_CLIENTE) });
  }
  expect(await existencias(request, palta.id)).toEqual(antes);
});

test("cambio de precio entre el carrito y la confirmación: 409 sin crear nada; el checkout muestra el precio nuevo", async ({ page, context, request }) => {
  const palta = await producto(request, "palta");
  const visto = await carritoCon(request, [{ productoId: palta.id, cantidad: 1 }]);
  await iniciarSesion(context, AUTH_CLIENTE);
  await page.goto("/checkout");
  await expect(page.getByRole("complementary", { name: "Total del pedido" })).toContainText(`S/ ${visto.total}`);
  const nuevoPrecio = (Number(palta.precio) + 1).toFixed(2);
  await request.patch(`${API}/api/v1/productos/${palta.id}`, { headers: h(AUTH_COMERCIANTE), data: { precio: nuevoPrecio } });
  try {
    const previos = (await (await request.get(`${API}/api/v1/pedidos?limite=1`, { headers: h(AUTH_CLIENTE) })).json()).total;
    await page.getByRole("button", { name: "Confirmar pedido" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Los precios cambiaron" })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Total del pedido" })).toContainText(`S/ ${nuevoPrecio}`);
    expect((await (await request.get(`${API}/api/v1/pedidos?limite=1`, { headers: h(AUTH_CLIENTE) })).json()).total).toBe(previos);
  } finally {
    await request.patch(`${API}/api/v1/productos/${palta.id}`, { headers: h(AUTH_COMERCIANTE), data: { precio: palta.precio } });
    await request.delete(`${API}/api/v1/carrito`, { headers: h(AUTH_CLIENTE) });
  }
});

test("reintentos y concurrencia: la misma clave crea UN pedido y reserva una vez; otra clave sobre el mismo carrito no duplica", async ({ request }) => {
  const palta = await producto(request, "palta");
  const antes = await existencias(request, palta.id);
  await carritoCon(request, [{ productoId: palta.id, cantidad: 2 }]);
  const k = clave("repetida");
  // 6 solicitudes simultáneas con la misma clave (doble clic, reintentos de red) y 2 con claves distintas.
  const respuestas = await Promise.all([...Array(6)].map(() => crear(request, k)).concat([crear(request, clave("otra-a")), crear(request, clave("otra-b"))]));
  const mismas = respuestas.slice(0, 6);
  const cuerpos = await Promise.all(respuestas.map((r) => r.json()));
  const creados = respuestas.filter((r) => r.status() === 201);
  expect(creados).toHaveLength(1); // exactamente un pedido nuevo entre las 8
  const ids = new Set(cuerpos.filter((_, i) => respuestas[i]!.ok()).map((c: { id: string }) => c.id));
  expect(ids.size).toBe(1);
  expect(mismas.every((r) => r.status() === 201 || r.status() === 200 || r.status() === 409)).toBe(true);
  // Las demás (otras claves sobre un carrito ya convertido) reciben «carrito vacío» y no reservan.
  expect(respuestas.filter((r) => r.status() === 409).length + respuestas.filter((r) => r.ok()).length).toBe(8);
  expect((await existencias(request, palta.id)).stockReservado).toBe(antes.stockReservado + 2);
  // Repetir la clave más tarde devuelve el mismo pedido (200) sin reservar otra vez.
  const id = [...ids][0]!;
  // Si ganó la clave `k`, su repetición es 200 con el mismo pedido; si ganó otra clave, `k` encontró el carrito vacío (409).
  const kCreo = mismas.some((r) => r.ok());
  const repetida = await crear(request, k);
  expect(repetida.status()).toBe(kCreo ? 200 : 409);
  if (kCreo) expect((await repetida.json()).id).toBe(id);
  expect((await existencias(request, palta.id)).stockReservado).toBe(antes.stockReservado + 2);
  // Limpieza: cancelar libera la reserva; cancelar otra vez es 409.
  expect((await request.post(`${API}/api/v1/pedidos/${id}/cancelacion`, { headers: h(AUTH_CLIENTE) })).status()).toBe(201);
  expect((await request.post(`${API}/api/v1/pedidos/${id}/cancelacion`, { headers: h(AUTH_CLIENTE) })).status()).toBe(409);
  expect(await existencias(request, palta.id)).toEqual(antes);
});

test("idempotencia secuencial: repetir la clave devuelve 200 con el mismo pedido y no reserva de nuevo", async ({ request }) => {
  const palta = await producto(request, "palta");
  const antes = await existencias(request, palta.id);
  await carritoCon(request, [{ productoId: palta.id, cantidad: 1 }]);
  const k = clave("secuencial");
  const primero = await crear(request, k);
  expect(primero.status()).toBe(201);
  const p1: Pedido = await primero.json();
  // El cliente vuelve a llenar el carrito: la repetición NO lo convierte ni reserva.
  await request.post(`${API}/api/v1/carrito/items`, { headers: h(AUTH_CLIENTE), data: { productoId: palta.id, cantidad: 1 } });
  const segundo = await crear(request, k);
  expect(segundo.status()).toBe(200);
  expect((await segundo.json()).id).toBe(p1.id);
  expect((await existencias(request, palta.id)).stockReservado).toBe(antes.stockReservado + 1);
  // Otro cliente no recupera el pedido ajeno.
  expect((await request.get(`${API}/api/v1/pedidos/${p1.id}`, { headers: h(AUTH_COMERCIANTE) })).status()).toBe(403);
  await request.post(`${API}/api/v1/pedidos/${p1.id}/cancelacion`, { headers: h(AUTH_CLIENTE) });
  await request.delete(`${API}/api/v1/carrito`, { headers: h(AUTH_CLIENTE) });
  expect(await existencias(request, palta.id)).toEqual(antes);
});
