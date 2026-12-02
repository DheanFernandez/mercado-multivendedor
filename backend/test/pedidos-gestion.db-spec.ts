/**
 * Cierre de pedidos (recojo y pago presencial) contra PostgreSQL REAL, con la pila completa: repositorios Prisma, unidad de
 * trabajo, inventario, carrito y catálogo reales, y los casos de uso de creación, gestión, cancelación y expiración.
 *
 * Se ejecuta en un ESQUEMA DESECHABLE de la base aislada (`helpers/esquema-desechable.ts`): pedidos, líneas e historial
 * son inmutables y no se borran; el esquema completo se elimina al final. El reloj de los casos de uso es controlado para
 * probar la expiración sin esperas (el inventario valida las fechas con la hora real, por eso los plazos son futuros).
 */
import { randomInt } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ObtenerCarritoParaPedido, VaciarCarritoDelPedido } from '../src/modules/cart/application/use-cases/pedido.use-cases.js';
import { ProductosVendiblesLoteAdapter } from '../src/modules/cart/infrastructure/adaptadores.js';
import { PrismaCarritoRepository } from '../src/modules/cart/infrastructure/prisma-carrito.repository.js';
import { ObtenerDetallesCatalogo } from '../src/modules/catalog/application/use-cases/catalogo.use-cases.js';
import { PrismaCatalogoRepository } from '../src/modules/catalog/infrastructure/prisma-catalogo.repository.js';
import { ConfirmarVentaReservada, LiberarReserva, ReservarInventario } from '../src/modules/inventory/application/use-cases/inventario.use-cases.js';
import { PrismaInventarioRepository } from '../src/modules/inventory/infrastructure/prisma-inventario.repository.js';
import type { PuestosPedidosPort } from '../src/modules/orders/application/ports/gestion.ports.js';
import type { UnidadDeTrabajo } from '../src/modules/orders/application/ports/unidad-de-trabajo.port.js';
import { CrearPedido } from '../src/modules/orders/application/use-cases/crear-pedido.use-case.js';
import { CambiarEstadoSubpedido, CancelarPedido, ExpirarPedidosVencidos } from '../src/modules/orders/application/use-cases/gestion-pedidos.use-cases.js';
import { generarCodigoPedido } from '../src/modules/orders/domain/codigo-pedido.js';
import { CarritoVacioError, TransicionEstadoInvalidaError } from '../src/modules/orders/domain/errors.js';
import { CarritoAdapter, InventarioAdapter } from '../src/modules/orders/infrastructure/adaptadores.js';
import { PrismaGestionSubpedidosRepository } from '../src/modules/orders/infrastructure/prisma-gestion-subpedidos.repository.js';
import { PrismaPedidoRepository } from '../src/modules/orders/infrastructure/prisma-pedido.repository.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { Rol, type Actor } from '../src/shared/domain/actor.js';
import { ErrorProhibido } from '../src/shared/domain/errors.js';
import type { PrismaService } from '../src/shared/infrastructure/prisma/prisma.service.js';
import { unidadDeTrabajo } from '../src/shared/infrastructure/prisma/unidad-de-trabajo.js';
import { crearEsquemaDesechable, type EsquemaDesechable } from './helpers/esquema-desechable.js';
import { etiqueta, Fixtures } from './helpers/inventario-db.js';

const PLAZO_MIN = 30;
let E: EsquemaDesechable;
let cliente: PrismaClient; // con resguardo, como PrismaService
let obs: PrismaClient; // otra conexión: prepara y observa
let fx: Fixtures;
const tag = etiqueta();
/** Reloj controlado de los casos de uso (la creación usa la hora real: el inventario exige vencimientos futuros). */
const reloj = { instante: null as Date | null, ahora() { return this.instante ?? new Date(); } };

type Puesto = { puestoId: string; titular: Actor; productoId: string; precio: string };
let A: Puesto;
let B: Puesto;
const personal = new Map<string, { usuarioIdTitular: string; usuarioIdsTrabajadores: string[] }>();
const puestos: PuestosPedidosPort = {
  async personal(id) { return personal.get(id) ?? null; },
  async idsDeTitular(u) { return [...personal].filter(([, p]) => p.usuarioIdTitular === u).map(([id]) => id); },
  async idsDeTrabajador() { return []; },
};

let crear: CrearPedido;
let cambiar: CambiarEstadoSubpedido;
let cancelar: CancelarPedido;
let expirar: ExpirarPedidosVencidos;
let gestion: PrismaGestionSubpedidosRepository;

async function puesto(precio: string): Promise<Puesto> {
  const { usuarioId, puestoId } = await fx.puesto();
  const productoId = await fx.producto(puestoId, 50);
  await obs.producto.update({ where: { id: productoId }, data: { estado: 'PUBLICADO', precio } });
  personal.set(puestoId, { usuarioIdTitular: usuarioId, usuarioIdsTrabajadores: [] });
  return { puestoId, titular: { id: usuarioId, rol: Rol.COMERCIANTE }, productoId, precio };
}

async function nuevoCliente(): Promise<Actor> {
  const u = await obs.usuario.create({ data: { email: `${tag}-${randomInt(1e9)}@prueba.test`, nombres: 'C', apellidos: 'L', rol: 'CLIENTE' } });
  return { id: u.id, rol: Rol.CLIENTE };
}

async function llenarCarrito(c: Actor, items: { p: Puesto; cantidad: number }[]) {
  await obs.carrito.create({
    data: { usuarioId: c.id, items: { create: items.map(({ p, cantidad }) => ({ productoId: p.productoId, puestoId: p.puestoId, cantidad })) } },
  });
}

const stock = async (p: Puesto) => {
  const f = await obs.inventario.findUniqueOrThrow({ where: { productoId: p.productoId }, select: { stockFisico: true, stockReservado: true } });
  return { stockFisico: Number(f.stockFisico), stockReservado: Number(f.stockReservado) }; // NUMERIC(12,3) llega como Decimal
};
const subDe = async (pedidoId: string, p: Puesto) => obs.subpedido.findFirstOrThrow({ where: { pedidoId, puestoId: p.puestoId } });
const reservasDe = (subpedidoId: string) => obs.reservaInventario.findMany({ where: { claveOperacion: `subpedido:${subpedidoId}` } });
const movimientosDe = (subpedidoId: string) => obs.movimientoInventario.findMany({ where: { referencia: `subpedido:${subpedidoId}` }, orderBy: { creadoEn: 'asc' } });

/** Pedido de un cliente nuevo con 3 u. en A y 2 u. en B (crea y devuelve sus subpedidos). */
async function pedidoDosPuestos(clave = `c-${randomInt(1e9)}`) {
  const c = await nuevoCliente();
  await llenarCarrito(c, [{ p: A, cantidad: 3 }, { p: B, cantidad: 2 }]);
  reloj.instante = null;
  const { pedido } = await crear.ejecutar(c, { claveIdempotencia: clave });
  return { c, pedido, subA: await subDe(pedido.id, A), subB: await subDe(pedido.id, B) };
}

beforeAll(async () => {
  E = await crearEsquemaDesechable('t031');
  cliente = E.cliente(12);
  obs = E.observador;
  fx = new Fixtures(obs, tag);
  // La aplicación exige sesiones en UTC (ver `salud.controller.ts`): se comprueba también aquí.
  const [z] = await cliente.$queryRaw<{ z: string }[]>`SELECT current_setting('TimeZone') AS z`;
  expect(z!.z).toBe('UTC');

  const ps = cliente as unknown as PrismaService;
  const uow: UnidadDeTrabajo = { ejecutar: (t) => unidadDeTrabajo(cliente, t) };
  const pedidos = new PrismaPedidoRepository(ps, { generar: () => generarCodigoPedido((m) => randomInt(m)) });
  gestion = new PrismaGestionSubpedidosRepository(ps);
  const carritos = new PrismaCarritoRepository(ps);
  const lote = new ProductosVendiblesLoteAdapter(new ObtenerDetallesCatalogo(new PrismaCatalogoRepository(ps)));
  const carrito = new CarritoAdapter(new ObtenerCarritoParaPedido(carritos, lote), new VaciarCarritoDelPedido(carritos));
  const inv = new PrismaInventarioRepository(ps);
  const inventario = new InventarioAdapter(new ReservarInventario(inv), new LiberarReserva(inv), new ConfirmarVentaReservada(inv));
  crear = new CrearPedido({ uow, pedidos, carrito, inventario, configuracion: { duracionMinutos: () => PLAZO_MIN }, reloj });
  cambiar = new CambiarEstadoSubpedido(uow, gestion, puestos, inventario, reloj);
  cancelar = new CancelarPedido(uow, pedidos, gestion, inventario, reloj);
  expirar = new ExpirarPedidosVencidos(uow, gestion, inventario, reloj);

  A = await puesto('4.50');
  B = await puesto('12.00');
}, 120_000);
afterAll(async () => { await E?.eliminar(); });

describe('expiración automática con reloj controlado', () => {
  it('antes del plazo no expira nada; después expira cada parte activa y libera EXACTAMENTE su reserva', async () => {
    const antesA = await stock(A);
    const antesB = await stock(B);
    const { pedido, subA, subB } = await pedidoDosPuestos();
    expect(await stock(A)).toEqual({ stockFisico: antesA.stockFisico, stockReservado: antesA.stockReservado + 3 });
    expect(await stock(B)).toEqual({ stockFisico: antesB.stockFisico, stockReservado: antesB.stockReservado + 2 });
    // La fecha guardada es el instante correcto (sesión UTC): vence a los 30 minutos de la creación.
    const fila = await obs.pedido.findUniqueOrThrow({ where: { id: pedido.id } });
    expect(fila.reservaVenceEn.getTime() - fila.creadoEn.getTime()).toBe(PLAZO_MIN * 60_000);

    reloj.instante = new Date(fila.reservaVenceEn.getTime() - 1000); // un segundo antes
    expect((await expirar.ejecutar()).expirados).toBe(0);
    reloj.instante = new Date(fila.reservaVenceEn.getTime() + 1000); // un segundo después
    expect((await expirar.ejecutar()).expirados).toBe(2);

    for (const s of [subA, subB]) {
      expect((await obs.subpedido.findUniqueOrThrow({ where: { id: s.id } })).estado).toBe('EXPIRADO');
      expect((await reservasDe(s.id)).every((r) => r.estado === 'LIBERADA')).toBe(true);
      const h = await obs.historialEstadoSubpedido.findMany({ where: { subpedidoId: s.id }, orderBy: { creadoEn: 'asc' } });
      expect(h.map((x) => [x.estadoAnterior, x.estadoNuevo, x.origen])).toEqual([[null, 'ESPERANDO_PAGO', 'CREAR_PEDIDO'], ['ESPERANDO_PAGO', 'EXPIRADO', 'EXPIRACION']]);
    }
    expect(await stock(A)).toEqual(antesA);
    expect(await stock(B)).toEqual(antesB);
    expect((await expirar.ejecutar()).expirados).toBe(0); // idempotente
    expect(await stock(A)).toEqual(antesA);
  });

  it('no expira lo entregado ni lo cancelado; sí lo que estaba en preparación o listo', async () => {
    const { pedido, subA, subB } = await pedidoDosPuestos();
    await cambiar.ejecutar(A.titular, subA.id, 'EN_PREPARACION');
    await cambiar.ejecutar(A.titular, subA.id, 'LISTO_PARA_RETIRO');
    await cambiar.ejecutar(A.titular, subA.id, 'ENTREGADO');
    await cambiar.ejecutar(B.titular, subB.id, 'EN_PREPARACION');
    const fila = await obs.pedido.findUniqueOrThrow({ where: { id: pedido.id } });
    reloj.instante = new Date(fila.reservaVenceEn.getTime() + 60_000);
    expect((await expirar.ejecutar()).expirados).toBe(1);
    expect((await obs.subpedido.findUniqueOrThrow({ where: { id: subA.id } })).estado).toBe('ENTREGADO');
    expect((await obs.subpedido.findUniqueOrThrow({ where: { id: subB.id } })).estado).toBe('EXPIRADO');
  });
});

describe('concurrencia de cambios de estado (bloqueo de fila)', () => {
  it('dos «empezar a preparar» simultáneos: uno gana y el otro ve el estado nuevo (409); una sola entrada de historial', async () => {
    for (let i = 0; i < 5; i++) {
      const { subA } = await pedidoDosPuestos();
      const r = await Promise.allSettled([cambiar.ejecutar(A.titular, subA.id, 'EN_PREPARACION'), cambiar.ejecutar(A.titular, subA.id, 'EN_PREPARACION')]);
      expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
      const fallo = r.find((x) => x.status === 'rejected') as PromiseRejectedResult;
      expect(fallo.reason).toBeInstanceOf(TransicionEstadoInvalidaError);
      expect(await obs.historialEstadoSubpedido.count({ where: { subpedidoId: subA.id, estadoNuevo: 'EN_PREPARACION' } })).toBe(1);
    }
  });

  it('entrega y expiración a la vez: exactamente un resultado, nunca venta y liberación del mismo stock', async () => {
    const resultados = { ENTREGADO: 0, EXPIRADO: 0 };
    for (let i = 0; i < 8; i++) {
      // Punto de partida limpio: lo que otras pruebas dejaron activo se expira antes de medir (si no, la expiración de
      // esta vuelta también lo liberaría y la comparación del stock mezclaría efectos ajenos).
      reloj.instante = new Date(Date.now() + 366 * 86_400_000);
      await expirar.ejecutar(500);
      reloj.instante = null;
      const antes = await stock(A);
      const { pedido, subA } = await pedidoDosPuestos();
      await cambiar.ejecutar(A.titular, subA.id, 'EN_PREPARACION');
      await cambiar.ejecutar(A.titular, subA.id, 'LISTO_PARA_RETIRO');
      const fila = await obs.pedido.findUniqueOrThrow({ where: { id: pedido.id } });
      reloj.instante = new Date(fila.reservaVenceEn.getTime() + 1000);
      await Promise.allSettled([cambiar.ejecutar(A.titular, subA.id, 'ENTREGADO'), expirar.ejecutar()]);
      reloj.instante = null;

      const final = (await obs.subpedido.findUniqueOrThrow({ where: { id: subA.id } })).estado;
      expect(['ENTREGADO', 'EXPIRADO']).toContain(final);
      resultados[final as 'ENTREGADO' | 'EXPIRADO']++;
      const reservas = await reservasDe(subA.id);
      const tipos = (await movimientosDe(subA.id)).map((m) => m.tipo).filter((t) => t === 'VENTA' || t === 'LIBERACION');
      const despues = await stock(A);
      if (final === 'ENTREGADO') {
        expect(reservas.every((r) => r.estado === 'CONFIRMADA')).toBe(true);
        expect(tipos).toEqual(['VENTA']);
        expect(despues).toEqual({ stockFisico: antes.stockFisico - 3, stockReservado: antes.stockReservado });
      } else {
        expect(reservas.every((r) => r.estado === 'LIBERADA')).toBe(true);
        expect(tipos).toEqual(['LIBERACION']);
        expect(despues).toEqual(antes);
      }
      // Limpieza de B (expirado en el mismo ciclo o pendiente): no debe quedar stock reservado colgado.
      const sB = await subDe(pedido.id, B);
      if (sB.estado === 'ESPERANDO_PAGO') await cambiar.ejecutar(B.titular, sB.id, 'CANCELADO');
      await obs.inventario.update({ where: { productoId: A.productoId }, data: { stockFisico: 50 } }); // reponer para la siguiente vuelta
    }
    // Ambos desenlaces son válidos; lo que se exige es la coherencia de cada uno.
    expect(resultados.ENTREGADO + resultados.EXPIRADO).toBe(8);
  });
});

describe('idempotencia de la confirmación', () => {
  it('10 confirmaciones simultáneas con la misma clave: un pedido, una reserva por puesto y el stock reservado una sola vez', async () => {
    const c = await nuevoCliente();
    await llenarCarrito(c, [{ p: A, cantidad: 1 }, { p: B, cantidad: 1 }]);
    const antesA = await stock(A);
    const r = await Promise.all([...Array(10)].map(() => crear.ejecutar(c, { claveIdempotencia: 'misma-clave' })));
    expect(new Set(r.map((x) => x.pedido.id)).size).toBe(1);
    expect(r.filter((x) => x.creado)).toHaveLength(1);
    expect(await obs.pedido.count({ where: { clienteId: c.id } })).toBe(1);
    const subs = await obs.subpedido.findMany({ where: { pedidoId: r[0]!.pedido.id } });
    for (const s of subs) expect(await reservasDe(s.id)).toHaveLength(1);
    expect((await stock(A)).stockReservado).toBe(antesA.stockReservado + 1);
  });

  it('claves distintas sobre el mismo carrito: una crea el pedido y las demás encuentran el carrito vacío', async () => {
    const c = await nuevoCliente();
    await llenarCarrito(c, [{ p: A, cantidad: 2 }]);
    const r = await Promise.allSettled([...Array(5)].map((_, i) => crear.ejecutar(c, { claveIdempotencia: `distinta-${i}` })));
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    for (const x of r.filter((y): y is PromiseRejectedResult => y.status === 'rejected')) expect(x.reason).toBeInstanceOf(CarritoVacioError);
    expect(await obs.pedido.count({ where: { clienteId: c.id } })).toBe(1);
  });
});

describe('coherencia de stock e importes tras cancelar y entregar', () => {
  it('entregar A y cancelar B: físico −3 en A, B intacto, sin reservas colgadas; total = Σ subtotales = Σ líneas', async () => {
    const antesA = await stock(A);
    const antesB = await stock(B);
    const { c, pedido, subA } = await pedidoDosPuestos();
    await cambiar.ejecutar(A.titular, subA.id, 'EN_PREPARACION');
    await cambiar.ejecutar(A.titular, subA.id, 'LISTO_PARA_RETIRO');
    await cambiar.ejecutar(A.titular, subA.id, 'ENTREGADO');
    await cancelar.ejecutar(c, pedido.id); // cancela solo lo pendiente (B)
    expect(await stock(A)).toEqual({ stockFisico: antesA.stockFisico - 3, stockReservado: antesA.stockReservado });
    expect(await stock(B)).toEqual(antesB);

    const [r] = await obs.$queryRaw<{ total: string; suma_sub: string; suma_lin: string; malas: number }[]>`
      SELECT p.total::text AS total,
             (SELECT sum(s.subtotal) FROM subpedidos s WHERE s.pedido_id = p.id)::text AS suma_sub,
             (SELECT sum(l.subtotal) FROM lineas_pedido l JOIN subpedidos s ON s.id = l.subpedido_id WHERE s.pedido_id = p.id)::text AS suma_lin,
             (SELECT count(*)::int FROM lineas_pedido l JOIN subpedidos s ON s.id = l.subpedido_id
               WHERE s.pedido_id = p.id AND l.subtotal <> l.precio_unitario * l.cantidad) AS malas
      FROM pedidos p WHERE p.id = ${pedido.id}::uuid`;
    expect(r).toEqual({ total: '37.50', suma_sub: '37.50', suma_lin: '37.50', malas: 0 }); // 3×4.50 + 2×12.00
  });
});

describe('aislamiento entre puestos', () => {
  it('el titular de B no avanza ni cancela la parte de A (403) y su listado nunca incluye partes de A', async () => {
    const { subA } = await pedidoDosPuestos();
    await expect(cambiar.ejecutar(B.titular, subA.id, 'EN_PREPARACION')).rejects.toBeInstanceOf(ErrorProhibido);
    await expect(cambiar.ejecutar(B.titular, subA.id, 'CANCELADO')).rejects.toBeInstanceOf(ErrorProhibido);
    expect((await obs.subpedido.findUniqueOrThrow({ where: { id: subA.id } })).estado).toBe('ESPERANDO_PAGO');
    const deB = await gestion.listar({ puestoIds: [B.puestoId], limite: 50, desplazamiento: 0 });
    expect(deB.items.length).toBeGreaterThan(0);
    expect(deB.items.every((x) => x.subpedido.puestoId === B.puestoId)).toBe(true);
  });
});

describe('cola de atención del puesto', () => {
  it('«Por atender» ordena del que espera desde antes al más reciente; el resto, del más reciente al más antiguo', async () => {
    await pedidoDosPuestos();
    await pedidoDosPuestos();
    const activos = ['ESPERANDO_PAGO', 'EN_PREPARACION', 'LISTO_PARA_RETIRO'] as const;
    const cola = await gestion.listar({ puestoIds: [A.puestoId], estados: [...activos], orden: 'antiguos', limite: 50, desplazamiento: 0 });
    const fechas = cola.items.map((x) => x.pedido.creadoEn.getTime());
    expect(fechas.length).toBeGreaterThanOrEqual(2);
    expect(fechas).toEqual([...fechas].sort((a, b) => a - b));
    const recientes = await gestion.listar({ puestoIds: [A.puestoId], estados: [...activos], limite: 50, desplazamiento: 0 });
    const f2 = recientes.items.map((x) => x.pedido.creadoEn.getTime());
    expect(f2).toEqual([...f2].sort((a, b) => b - a));
  });
});
