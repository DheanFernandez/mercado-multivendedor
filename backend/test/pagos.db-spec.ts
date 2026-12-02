/**
 * Pagos en línea (ADR-005) contra PostgreSQL REAL con la pila de Pedidos completa: pedido real con dos puestos, fachada
 * `PedidosParaPagos`, repositorio Prisma de pagos y la guarda «pago en curso». La pasarela es SIMULADA (no se llama a
 * Mercado Pago). Se ejecuta en un ESQUEMA DESECHABLE de la base aislada, que se elimina al terminar.
 */
import { randomInt, randomUUID } from 'node:crypto';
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
import { CambiarEstadoSubpedido, ExpirarPedidosVencidos } from '../src/modules/orders/application/use-cases/gestion-pedidos.use-cases.js';
import { PedidosParaPagos } from '../src/modules/orders/application/use-cases/pedidos-para-pagos.js';
import { generarCodigoPedido } from '../src/modules/orders/domain/codigo-pedido.js';
import { PagoEnLineaEnCursoError } from '../src/modules/orders/domain/errors.js';
import { CarritoAdapter, InventarioAdapter, PagoEnLineaPrismaAdapter } from '../src/modules/orders/infrastructure/adaptadores.js';
import { PrismaGestionSubpedidosRepository } from '../src/modules/orders/infrastructure/prisma-gestion-subpedidos.repository.js';
import { PrismaPedidoRepository } from '../src/modules/orders/infrastructure/prisma-pedido.repository.js';
import { ConciliarPagos, IniciarPagoEnLinea, ProcesarReembolsos, SincronizarPago } from '../src/modules/payments/application/pagos.use-cases.js';
import { PagoActivoExistenteError, type ServiciosPagos } from '../src/modules/payments/application/ports.js';
import { CONFIG, PasarelaFalsa } from '../src/modules/payments/application/test-doubles.js';
import { PrismaPagoRepository } from '../src/modules/payments/infrastructure/prisma-pago.repository.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { Rol, type Actor } from '../src/shared/domain/actor.js';
import type { PrismaService } from '../src/shared/infrastructure/prisma/prisma.service.js';
import { unidadDeTrabajo } from '../src/shared/infrastructure/prisma/unidad-de-trabajo.js';
import { crearEsquemaDesechable, type EsquemaDesechable } from './helpers/esquema-desechable.js';
import { etiqueta, Fixtures } from './helpers/inventario-db.js';

const PLAZO_MIN = 60;
let E: EsquemaDesechable;
let cliente: PrismaClient;
let obs: PrismaClient;
let fx: Fixtures;
const tag = etiqueta();
const reloj = { instante: null as Date | null, ahora() { return this.instante ?? new Date(); } };

type Puesto = { puestoId: string; titular: Actor; productoId: string };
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
let expirar: ExpirarPedidosVencidos;
let repo: PrismaPagoRepository;
let fachada: PedidosParaPagos;
let pasarela: PasarelaFalsa;
let s: ServiciosPagos;
let sincronizar: SincronizarPago;
let reembolsos: ProcesarReembolsos;
let conciliar: ConciliarPagos;
let iniciar: IniciarPagoEnLinea;

async function puesto(precio: string): Promise<Puesto> {
  const { usuarioId, puestoId } = await fx.puesto();
  const productoId = await fx.producto(puestoId, 50);
  await obs.producto.update({ where: { id: productoId }, data: { estado: 'PUBLICADO', precio } });
  personal.set(puestoId, { usuarioIdTitular: usuarioId, usuarioIdsTrabajadores: [] });
  return { puestoId, titular: { id: usuarioId, rol: Rol.COMERCIANTE }, productoId };
}

/** Pedido real de un cliente nuevo: 3 u. × 4.50 en A y 2 u. × 12.00 en B = 37.50. */
async function pedidoDosPuestos() {
  const u = await obs.usuario.create({ data: { email: `${tag}-${randomInt(1e9)}@prueba.test`, nombres: 'C', apellidos: 'L', rol: 'CLIENTE' } });
  const c: Actor = { id: u.id, rol: Rol.CLIENTE };
  await obs.carrito.create({ data: { usuarioId: c.id, items: { create: [{ productoId: A.productoId, puestoId: A.puestoId, cantidad: 3 }, { productoId: B.productoId, puestoId: B.puestoId, cantidad: 2 }] } } });
  reloj.instante = null;
  const { pedido } = await crear.ejecutar(c, { claveIdempotencia: `c-${randomInt(1e9)}` });
  const sub = (p: Puesto) => obs.subpedido.findFirstOrThrow({ where: { pedidoId: pedido.id, puestoId: p.puestoId } });
  return { c, pedido, subA: await sub(A), subB: await sub(B) };
}

const estados = async (pedidoId: string) => (await obs.subpedido.findMany({ where: { pedidoId }, orderBy: { subtotal: 'asc' } })).map((x) => x.estado);

beforeAll(async () => {
  E = await crearEsquemaDesechable('t041');
  cliente = E.cliente(12);
  obs = E.observador;
  fx = new Fixtures(obs, tag);
  const ps = cliente as unknown as PrismaService;
  const uow: UnidadDeTrabajo = { ejecutar: (t) => unidadDeTrabajo(cliente, t) };
  const pedidos = new PrismaPedidoRepository(ps, { generar: () => generarCodigoPedido((m) => randomInt(m)) });
  const gestion = new PrismaGestionSubpedidosRepository(ps);
  const carritos = new PrismaCarritoRepository(ps);
  const lote = new ProductosVendiblesLoteAdapter(new ObtenerDetallesCatalogo(new PrismaCatalogoRepository(ps)));
  const carrito = new CarritoAdapter(new ObtenerCarritoParaPedido(carritos, lote), new VaciarCarritoDelPedido(carritos));
  const inv = new PrismaInventarioRepository(ps);
  const inventario = new InventarioAdapter(new ReservarInventario(inv), new LiberarReserva(inv), new ConfirmarVentaReservada(inv));
  crear = new CrearPedido({ uow, pedidos, carrito, inventario, configuracion: { duracionMinutos: () => PLAZO_MIN }, reloj });
  cambiar = new CambiarEstadoSubpedido(uow, gestion, puestos, inventario, reloj, new PagoEnLineaPrismaAdapter(ps));
  expirar = new ExpirarPedidosVencidos(uow, gestion, inventario, reloj);

  repo = new PrismaPagoRepository(ps);
  fachada = new PedidosParaPagos(pedidos, gestion, inventario, reloj);
  pasarela = new PasarelaFalsa();
  s = { ahora: () => reloj.ahora(), nuevoId: () => randomUUID(), unidad: (t) => unidadDeTrabajo(cliente, t) };
  reembolsos = new ProcesarReembolsos(repo, pasarela, s);
  sincronizar = new SincronizarPago(repo, fachada, s, reembolsos);
  conciliar = new ConciliarPagos(repo, pasarela, fachada, sincronizar, reembolsos, s);
  iniciar = new IniciarPagoEnLinea(CONFIG, fachada, repo, pasarela, s, conciliar);

  A = await puesto('4.50');
  B = await puesto('12.00');
}, 120_000);
afterAll(async () => { await E?.eliminar(); });

describe('pago en línea aprobado (PostgreSQL real, pasarela simulada)', () => {
  it('importe exacto en NUMERIC; la aprobación pasa los dos puestos a PAGO_APROBADO en la misma transacción', async () => {
    const { c, pedido, subA } = await pedidoDosPuestos();
    const pago = await iniciar.ejecutar(c, pedido.id);
    expect(pago.montoCentimos).toBe(3750);
    expect(String((await obs.pago.findUniqueOrThrow({ where: { id: pago.id } })).monto)).toBe('37.5');

    // Con el pago en curso, el puesto no puede tratarlo como «pago al recoger».
    await expect(cambiar.ejecutar(A.titular, subA.id, 'EN_PREPARACION')).rejects.toBeInstanceOf(PagoEnLineaEnCursoError);

    pasarela.registrarPago({ id: '81001', referencia: pago.id, montoCentimos: 3750 });
    const pp = (await pasarela.consultarPago('81001'))!;
    // Cinco notificaciones simultáneas del mismo cobro: una sola aprobación.
    const r = await Promise.all(Array.from({ length: 5 }, () => sincronizar.aplicar(pp, 'PRUEBA')));
    expect(r.filter((x) => x === 'APROBADO')).toHaveLength(1);
    expect(await estados(pedido.id)).toEqual(['PAGO_APROBADO', 'PAGO_APROBADO']);
    const h = await obs.historialEstadoSubpedido.findMany({ where: { subpedido: { pedidoId: pedido.id }, estadoNuevo: 'PAGO_APROBADO' } });
    expect(h).toHaveLength(2);
    expect(h.every((x) => x.origen === 'PAGO' && x.actorId === null)).toBe(true);
    expect(await obs.pago.findUniqueOrThrow({ where: { id: pago.id } })).toMatchObject({ estado: 'APROBADO', pagoProveedorId: '81001' });

    // Pagado: el puesto prepara y entrega su parte normalmente.
    expect((await cambiar.ejecutar(A.titular, subA.id, 'EN_PREPARACION')).subpedido.estado).toBe('EN_PREPARACION');
  });

  it('un puesto que cancela su parte de un pedido pagado: la conciliación devuelve exactamente su subtotal, una vez', async () => {
    const { c, pedido, subB } = await pedidoDosPuestos();
    const pago = await iniciar.ejecutar(c, pedido.id);
    pasarela.registrarPago({ id: '81002', referencia: pago.id, montoCentimos: 3750 });
    await sincronizar.aplicar((await pasarela.consultarPago('81002'))!, 'PRUEBA');
    await cambiar.ejecutar(B.titular, subB.id, 'CANCELADO');
    await obs.pago.update({ where: { id: pago.id }, data: { actualizadoEn: new Date(Date.now() - 60_000) } });
    await conciliar.ejecutar();
    await conciliar.ejecutar();
    const rs = await obs.reembolsoPago.findMany({ where: { pagoId: pago.id } });
    expect(rs.map((x) => [x.subpedidoId, String(x.monto), x.estado, x.clave])).toEqual([[subB.id, '24', 'APROBADO', `SUBPEDIDO:${subB.id}`]]);
    expect(await obs.pago.findUniqueOrThrow({ where: { id: pago.id } })).toMatchObject({ estado: 'APROBADO' });
    expect(String((await obs.pago.findUniqueOrThrow({ where: { id: pago.id } })).montoReembolsado)).toBe('24');
  });
});

describe('seguridad del cobro', () => {
  it('nunca hay dos intentos activos por pedido, aunque se creen a la vez (índice único parcial)', async () => {
    const { pedido } = await pedidoDosPuestos();
    const venceEn = new Date(Date.now() + 600_000);
    const r = await Promise.allSettled(Array.from({ length: 6 }, () => s.unidad(() => repo.crear({ id: randomUUID(), pedidoId: pedido.id, entorno: 'PRUEBA', montoCentimos: 3750, moneda: 'PEN', venceEn }, new Date()))));
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    for (const x of r) if (x.status === 'rejected') expect(x.reason).toBeInstanceOf(PagoActivoExistenteError);
    expect(await obs.pago.count({ where: { pedidoId: pedido.id } })).toBe(1);
  });

  it('aprobación después de vencer la reserva: no se entrega nada y se devuelve todo el dinero', async () => {
    const { c, pedido } = await pedidoDosPuestos();
    const pago = await iniciar.ejecutar(c, pedido.id);
    const fila = await obs.pedido.findUniqueOrThrow({ where: { id: pedido.id } });
    reloj.instante = new Date(fila.reservaVenceEn.getTime() + 1000);
    await expirar.ejecutar();
    expect(await estados(pedido.id)).toEqual(['EXPIRADO', 'EXPIRADO']);
    pasarela.registrarPago({ id: '81003', referencia: pago.id, montoCentimos: 3750 });
    expect(await sincronizar.aplicar((await pasarela.consultarPago('81003'))!, 'PRUEBA')).toBe('COMPENSADO');
    reloj.instante = null;
    expect(await estados(pedido.id)).toEqual(['EXPIRADO', 'EXPIRADO']);
    expect(await obs.pago.findUniqueOrThrow({ where: { id: pago.id } })).toMatchObject({ estado: 'REEMBOLSADO', pagoProveedorId: '81003' });
    expect((await obs.reembolsoPago.findMany({ where: { pagoId: pago.id } })).map((x) => [String(x.monto), x.estado, x.clave])).toEqual([['37.5', 'APROBADO', 'TOTAL:81003']]);
    expect(pasarela.reembolsos.filter((x) => x.pagoProveedorId === '81003')).toHaveLength(1);
  });

  it('la auditoría del pago es de solo inserción y las notificaciones duplicadas se descartan', async () => {
    const ev = await obs.eventoPago.findFirstOrThrow();
    await expect(obs.eventoPago.update({ where: { id: ev.id }, data: { tipo: 'ALTERADO' } })).rejects.toThrow();
    await expect(obs.eventoPago.delete({ where: { id: ev.id } })).rejects.toThrow();
    const n = { proveedor: 'MERCADO_PAGO', idSolicitud: `req-${randomInt(1e9)}`, tipo: 'payment', accion: null, recursoId: '1', firmaValida: true, resultado: 'RECIBIDA' };
    const r = await Promise.all(Array.from({ length: 5 }, () => repo.registrarNotificacion({ ...n, id: randomUUID() }, new Date())));
    expect(r.filter((x) => x.nueva)).toHaveLength(1);
  });

  it('una solicitud de reembolso repetida no aborta la transacción ni se duplica', async () => {
    const pago = await obs.pago.findFirstOrThrow({ where: { estado: 'APROBADO' } });
    const clave = `PRUEBA:${randomInt(1e9)}`;
    const datos = { pagoId: pago.id, subpedidoId: null, pagoProveedorId: pago.pagoProveedorId!, montoCentimos: 100, motivo: 'PRUEBA', clave };
    const r = await s.unidad(async () => {
      const a = await repo.solicitarReembolso({ ...datos, id: randomUUID() }, new Date());
      const b = await repo.solicitarReembolso({ ...datos, id: randomUUID() }, new Date());
      await repo.registrarEvento({ pagoId: pago.id, tipo: 'PRUEBA' }, new Date()); // la transacción sigue viva
      return [a.creado, b.creado];
    });
    expect(r).toEqual([true, false]);
    expect(await obs.reembolsoPago.count({ where: { clave } })).toBe(1);
  });
});
