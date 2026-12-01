import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { type APIRequestContext, expect, test } from "@playwright/test";
import { AUTH_ADMIN, AUTH_CLIENTE, firmarToken, iniciarSesion } from "./sesion";

/**
 * Varios comerciantes INDEPENDIENTES con la API y PostgreSQL reales (`mercado_dev`): el administrador da de alta a dos
 * cuentas desde el panel (rol + perfil + puesto), cada una publica y gestiona SOLO lo suyo y ninguna obtiene permisos de
 * administración.
 *
 * Las identidades son del emisor LOCAL de pruebas (no son cuentas de Supabase): prueban el código del alta y de la
 * separación de permisos, no un inicio de sesión real. Se vinculan con `db:dev:vincular` (guarda: solo mercado_dev) y se
 * rotulan «E2E». Nada se borra: al terminar cada puesto cancela su parte del pedido y se suspenden ambos comerciantes, lo que retira sus
 * productos del catálogo.
 */
const API = "http://localhost:3120";
const h = (sub: string) => ({ Authorization: `Bearer ${firmarToken(sub)}` });
const sufijo = Date.now().toString(36).slice(-5).toUpperCase();

type Cuenta = { authId: string; email: string; usuarioId: string };
const cuentas: Record<"a" | "b", Cuenta> = {} as never;
const estado: { comercianteA?: string; comercianteB?: string; puestoA?: string; puestoB?: string; productoA?: string; productoB?: string; pedido?: string } = {};

/** Crea la identidad local (rol CLIENTE) como haría `npm run db:dev:vincular`. */
function vincular(nombre: string): Cuenta {
  const authId = randomUUID();
  const email = `e2e.${nombre.toLowerCase()}.${sufijo.toLowerCase()}@demo.mercado.test`;
  const salida = execFileSync(
    process.execPath,
    ["../ops/demo/demo-db.mjs", "vincular", "--auth-id", authId, "--email", email, "--nombres", `E2E ${nombre}`, "--apellidos", `Prueba ${sufijo}`],
    { cwd: "../backend", encoding: "utf8", env: process.env },
  );
  const r = JSON.parse(salida.slice(salida.indexOf("{"))) as { id: string; rol: string };
  expect(r.rol).toBe("CLIENTE");
  return { authId, email, usuarioId: r.id };
}

async function crearProducto(request: APIRequestContext, sub: string, puestoId: string, nombre: string, precio: string) {
  const categorias = (await (await request.get(`${API}/api/v1/categorias`)).json()) as { id: string; estado?: string }[];
  const r = await request.post(`${API}/api/v1/productos`, {
    headers: h(sub),
    data: { puestoId, categoriaId: categorias[0]!.id, nombre, descripcion: "Producto de prueba automática", precio, unidadVenta: "KILOGRAMO" },
  });
  expect(r.status(), await r.text()).toBe(201);
  const p = (await r.json()) as { id: string };
  expect((await request.patch(`${API}/api/v1/productos/${p.id}/estado`, { headers: h(sub), data: { accion: "PUBLICAR" } })).ok()).toBe(true);
  const ingreso = await request.post(`${API}/api/v1/inventario/productos/${p.id}/movimientos`, { headers: h(sub), data: { tipo: "INGRESO", cantidad: 20, motivo: "Prueba automática: stock inicial" } });
  expect(ingreso.ok(), await ingreso.text()).toBe(true);
  return p.id;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(() => {
  cuentas.a = vincular("Alfa");
  cuentas.b = vincular("Beta");
});

test("el administrador da de alta a un comerciante desde el panel en un solo paso", async ({ page, context }) => {
  await iniciarSesion(context, AUTH_ADMIN);
  await page.goto("/panel/comerciantes");
  const alta = page.getByRole("region", { name: "Dar de alta a un comerciante con cuenta" });
  await alta.getByLabel("Buscar por nombre o correo").fill(cuentas.a.email);
  await alta.getByLabel("Cuenta").selectOption(cuentas.a.usuarioId);
  await alta.getByLabel("Nombre comercial").fill(`E2E Verduras Alfa ${sufijo}`);
  await alta.getByLabel("Código del puesto").fill(`E2A-${sufijo}`);
  await alta.getByLabel("Nombre del puesto").fill("Puesto de prueba Alfa");
  await alta.getByRole("button", { name: "Revisar alta" }).click();
  const confirmar = alta.getByRole("group", { name: "Confirmar alta" });
  await expect(confirmar).toContainText("No tendrá permisos de administración");
  await confirmar.getByRole("button", { name: "Dar de alta" }).click();
  await expect(page.getByText(`Alta completa: E2E Verduras Alfa ${sufijo}`)).toBeVisible();

  // Comprobación en el servidor: rol, perfil y puesto.
  const yo = await (await page.request.get(`${API}/api/v1/auth/me`, { headers: h(cuentas.a.authId) })).json();
  expect(yo.rol).toBe("COMERCIANTE");
  const puestos = (await (await page.request.get(`${API}/api/v1/puestos`, { headers: h(cuentas.a.authId) })).json()) as { id: string; codigo: string; comercianteId: string }[];
  expect(puestos.map((p) => p.codigo)).toEqual([`E2A-${sufijo}`]);
  estado.puestoA = puestos[0]!.id;
  estado.comercianteA = puestos[0]!.comercianteId;
});

test("segundo comerciante independiente (alta por la API con los mismos permisos de administrador)", async ({ request }) => {
  expect((await request.patch(`${API}/api/v1/usuarios/${cuentas.b.usuarioId}/rol`, { headers: h(AUTH_ADMIN), data: { rol: "COMERCIANTE" } })).ok()).toBe(true);
  const c = await request.post(`${API}/api/v1/comerciantes`, { headers: h(AUTH_ADMIN), data: { usuarioId: cuentas.b.usuarioId, nombreComercial: `E2E Abarrotes Beta ${sufijo}` } });
  expect(c.status()).toBe(201);
  estado.comercianteB = ((await c.json()) as { id: string }).id;
  const p = await request.post(`${API}/api/v1/puestos`, { headers: h(AUTH_ADMIN), data: { comercianteId: estado.comercianteB, codigo: `E2B-${sufijo}`, nombre: "Puesto de prueba Beta" } });
  expect(p.status()).toBe(201);
  estado.puestoB = ((await p.json()) as { id: string }).id;
  // Un comerciante no puede darse de alta a sí mismo ni a otros.
  expect((await request.post(`${API}/api/v1/comerciantes`, { headers: h(cuentas.b.authId), data: { usuarioId: cuentas.a.usuarioId, nombreComercial: "X" } })).status()).toBe(403);
});

test("cada comerciante publica, cambia el precio y registra inventario SOLO en su puesto", async ({ request, page, context }) => {
  estado.productoA = await crearProducto(request, cuentas.a.authId, estado.puestoA!, `E2E Tomate Alfa ${sufijo}`, "4.50");
  estado.productoB = await crearProducto(request, cuentas.b.authId, estado.puestoB!, `E2E Arroz Beta ${sufijo}`, "3.20");

  // Cambio de precio propio.
  const cambio = await request.patch(`${API}/api/v1/productos/${estado.productoA}`, { headers: h(cuentas.a.authId), data: { precio: "4.90" } });
  expect(cambio.ok(), await cambio.text()).toBe(true);

  // Nada sobre el puesto del otro: crear, cambiar precio, publicar, inventario.
  const ajenos = [
    request.post(`${API}/api/v1/productos`, { headers: h(cuentas.a.authId), data: { puestoId: estado.puestoB, categoriaId: "00000000-0000-4000-8000-000000000000", nombre: "Intruso", precio: "1.00", unidadVenta: "UNIDAD" } }),
    request.patch(`${API}/api/v1/productos/${estado.productoB}`, { headers: h(cuentas.a.authId), data: { precio: "0.10" } }),
    request.patch(`${API}/api/v1/productos/${estado.productoB}/estado`, { headers: h(cuentas.a.authId), data: { accion: "DESACTIVAR" } }),
    request.post(`${API}/api/v1/inventario/productos/${estado.productoB}/movimientos`, { headers: h(cuentas.a.authId), data: { tipo: "AJUSTE", cantidad: -5, motivo: "Intruso" } }),
    request.patch(`${API}/api/v1/puestos/${estado.puestoB}`, { headers: h(cuentas.a.authId), data: { nombre: "Intruso" } }),
  ];
  for (const r of await Promise.all(ajenos)) expect([403, 404], `${r.url()} → ${r.status()}`).toContain(r.status());
  // Sin permisos de administración.
  for (const ruta of ["/api/v1/usuarios", "/api/v1/comerciantes", `/api/v1/comerciantes/${estado.comercianteB}`]) {
    expect((await request.get(`${API}${ruta}`, { headers: h(cuentas.a.authId) })).status(), ruta).toBe(403);
  }
  expect((await request.patch(`${API}/api/v1/usuarios/${cuentas.a.usuarioId}/rol`, { headers: h(cuentas.a.authId), data: { rol: "ADMINISTRADOR" } })).status()).toBe(403);
  // Su listado de productos e inventario solo contiene lo suyo.
  const propios = (await (await request.get(`${API}/api/v1/productos?limite=50`, { headers: h(cuentas.a.authId) })).json()) as { datos: { id: string }[] };
  expect(propios.datos.map((p) => p.id)).toEqual([estado.productoA]);
  const precioB = (await (await request.get(`${API}/api/v1/productos/${estado.productoB}`, { headers: h(cuentas.b.authId) })).json()) as { precio: string };
  expect(precioB.precio).toBe("3.20");

  // El catálogo público muestra el precio nuevo y el panel del comerciante A su producto.
  const cat = (await (await request.get(`${API}/api/v1/catalogo/productos?q=${encodeURIComponent(`E2E Tomate Alfa ${sufijo}`)}`)).json()) as { datos: { precio: string }[] };
  expect(cat.datos[0]?.precio).toBe("4.90");
  await iniciarSesion(context, cuentas.a.authId);
  await page.goto("/panel/productos");
  await expect(page.getByText(`E2E Tomate Alfa ${sufijo}`)).toBeVisible();
  await expect(page.getByText(`E2E Arroz Beta ${sufijo}`)).toHaveCount(0);
});

test("un pedido de los dos puestos: cada comerciante ve y atiende SOLO su parte", async ({ request, page, context }) => {
  await request.delete(`${API}/api/v1/carrito`, { headers: h(AUTH_CLIENTE) });
  for (const productoId of [estado.productoA!, estado.productoB!]) {
    expect((await request.post(`${API}/api/v1/carrito/items`, { headers: h(AUTH_CLIENTE), data: { productoId, cantidad: 2 } })).ok()).toBe(true);
  }
  const r = await request.post(`${API}/api/v1/pedidos`, { headers: h(AUTH_CLIENTE), data: { claveIdempotencia: `e2e:comerciantes:${sufijo}:${Date.now()}` } });
  expect(r.status()).toBe(201);
  const pedido = (await r.json()) as { id: string; codigo: string; total: string; subpedidos: { id: string; puesto: { id: string } }[] };
  estado.pedido = pedido.id;
  expect(pedido.total).toBe("16.20"); // 2 × 4.90 + 2 × 3.20, precios del servidor

  const deA = (await (await request.get(`${API}/api/v1/subpedidos?estado=ACTIVOS`, { headers: h(cuentas.a.authId) })).json()) as { datos: { id: string; puesto: { id: string }; subtotal: string }[] };
  expect(deA.datos.map((s) => s.puesto.id)).toEqual([estado.puestoA]);
  expect(deA.datos[0]!.subtotal).toBe("9.80");
  const subB = pedido.subpedidos.find((s) => s.puesto.id === estado.puestoB)!;
  expect((await request.patch(`${API}/api/v1/subpedidos/${subB.id}/estado`, { headers: h(cuentas.a.authId), data: { estado: "EN_PREPARACION" } })).status()).toBe(403);

  // A lo atiende desde su panel.
  await iniciarSesion(context, cuentas.a.authId);
  await page.goto("/panel/pedidos");
  const tarjeta = page.getByRole("article", { name: `Pedido ${pedido.codigo}` });
  await expect(tarjeta).toContainText(`E2E Tomate Alfa ${sufijo}`);
  await expect(tarjeta).not.toContainText(`E2E Arroz Beta ${sufijo}`);
  await tarjeta.getByRole("button", { name: /Empezar a preparar/ }).click();
  await expect(page.getByText(`Pedido ${pedido.codigo} actualizado.`)).toBeVisible();
});

test.afterAll(async ({ request }) => {
  // Limpieza sin borrar: se cancela el pedido (libera las reservas) y se suspenden los comerciantes de prueba.
  // Cada puesto cancela SU parte (la de A ya está en preparación, que el cliente no puede cancelar): libera las reservas.
  if (estado.pedido) {
    for (const c of [cuentas.a, cuentas.b]) {
      const r = (await (await request.get(`${API}/api/v1/subpedidos?estado=ACTIVOS`, { headers: h(c.authId) })).json()) as { datos: { id: string }[] };
      for (const s of r.datos) await request.patch(`${API}/api/v1/subpedidos/${s.id}/estado`, { headers: h(c.authId), data: { estado: "CANCELADO" } });
    }
  }
  await request.delete(`${API}/api/v1/carrito`, { headers: h(AUTH_CLIENTE) });
  for (const id of [estado.comercianteA, estado.comercianteB]) {
    if (id) await request.patch(`${API}/api/v1/comerciantes/${id}/estado`, { headers: h(AUTH_ADMIN), data: { activo: false } });
  }
});
