import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { Rol, type Actor } from '../../../../shared/domain/actor.js';
import { ErrorDeValidacion, ErrorProhibido } from '../../../../shared/domain/errors.js';
import { PagoEnLineaEnCursoError, PedidoNoCancelableError, PedidoNoEncontradoError, SubpedidoNoEncontradoError, TransicionEstadoInvalidaError } from '../../domain/errors.js';
import type { EstadoSubpedido } from '../../domain/estado-subpedido.js';
import { Pedido } from '../../domain/pedido.entity.js';
import type { EntradaHistorial } from '../../domain/subpedido.entity.js';
import type { CierreReservaPort, FiltroSubpedidos, GestionSubpedidosRepository, PuestosPedidosPort, SubpedidoConPedido } from '../ports/gestion.ports.js';
import type { Paginacion, PedidoRepository, ResumenPedido } from '../ports/pedido.repository.js';
import type { UnidadDeTrabajo } from '../ports/unidad-de-trabajo.port.js';
import {
  CambiarEstadoSubpedido,
  CancelarPedido,
  ConsultarPedido,
  ExpirarPedidosVencidos,
  ListarPedidos,
  ListarSubpedidosGestion,
} from './gestion-pedidos.use-cases.js';
import { ORIGEN_PAGO, PedidosParaPagos } from './pedidos-para-pagos.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const cliente: Actor = { id: id(1), rol: Rol.CLIENTE };
const otroCliente: Actor = { id: id(2), rol: Rol.CLIENTE };
const ana: Actor = { id: id(10), rol: Rol.COMERCIANTE }; // titular del puesto A
const beto: Actor = { id: id(11), rol: Rol.COMERCIANTE }; // titular del puesto B
const teo: Actor = { id: id(20), rol: Rol.TRABAJADOR_PUESTO }; // trabajador del puesto A
const admin: Actor = { id: id(30), rol: Rol.ADMINISTRADOR };
const A = { id: id(100), codigo: 'A-1', nombre: 'Frutas' };
const B = { id: id(101), codigo: 'B-1', nombre: 'Verduras' };
const AHORA = new Date('2026-11-30T10:00:00Z');

/** Almacén en memoria con la misma semántica que PostgreSQL: el estado y el historial se guardan por separado. */
class Almacen implements PedidoRepository, CierreReservaPort {
  pedidos = new Map<string, Pedido>();
  /** clave → estado de la reserva */
  reservas = new Map<string, 'RESERVADA' | 'LIBERADA' | 'CONFIRMADA'>();
  fallarAlCerrar = false;

  sembrar(p: Pedido) {
    this.pedidos.set(p.id, p);
    for (const s of p.subpedidos) this.reservas.set(`subpedido:${s.id}`, 'RESERVADA');
  }
  private buscarSub(subId: string): SubpedidoConPedido | null {
    for (const pedido of this.pedidos.values()) {
      const subpedido = pedido.subpedidos.find((s) => s.id === subId);
      if (subpedido) return { pedido, subpedido };
    }
    return null;
  }
  // PedidoRepository (solo lo que usan estos casos de uso)
  async bloquearCliente() {}
  async buscarPorClave() { return null; }
  async insertar(p: Pedido) { return p; }
  async guardarDetalle() {}
  async buscarPorId(clienteId: string, pid: string) { const p = this.pedidos.get(pid); return p && p.clienteId === clienteId ? p : null; }
  async buscarPorIdInterno(pid: string) { return this.pedidos.get(pid) ?? null; }
  async listar(clienteId: string, f: Paginacion): Promise<{ items: ResumenPedido[]; total: number }> {
    const propios = [...this.pedidos.values()].filter((p) => p.clienteId === clienteId);
    return { items: propios.slice(f.desplazamiento, f.desplazamiento + f.limite).map((p) => ({ id: p.id, codigo: p.codigo!, creadoEn: p.creadoEn, estadoGeneral: p.estadoGeneral, totalCentimos: p.totalCentimos, cantidadSubpedidos: p.subpedidos.length })), total: propios.length };
  }
  async historial() { return null; }
  // GestionSubpedidosRepository
  async bloquear(subId: string) { return this.buscarSub(subId); }
  async guardarEstado(subId: string, estado: EstadoSubpedido, e: EntradaHistorial) {
    const { pedido, subpedido } = this.buscarSub(subId)!;
    const nuevo = subpedido.transicionar(estado, { origen: e.origen, actorId: e.actorId, creadoEn: e.creadoEn });
    this.pedidos.set(pedido.id, Pedido.reconstituir({
      id: pedido.id, codigo: pedido.codigo!, clienteId: pedido.clienteId, claveIdempotencia: pedido.claveIdempotencia, carritoId: pedido.carritoId,
      huellaCarrito: pedido.huellaCarrito, totalCentimos: pedido.totalCentimos, reservaVenceEn: pedido.reservaVenceEn, creadoEn: pedido.creadoEn,
      subpedidos: pedido.subpedidos.map((s) => {
        const x = s.id === subId ? nuevo : s;
        return { id: x.id, puestoId: x.puestoId, puesto: x.puesto, estado: x.estado, subtotalCentimos: x.subtotalCentimos, historial: [...x.historial],
          lineas: x.lineas.map((l) => ({ id: l.id, productoId: l.productoId, nombre: l.nombre, unidadVenta: l.unidadVenta, presentacion: l.presentacion, cantidad: l.cantidad, precioUnitarioCentimos: l.precioUnitarioCentimos, subtotalCentimos: l.subtotalCentimos })) };
      }),
    }));
  }
  /** Vista de gestión por puesto (el `listar` de la clase es el del cliente). */
  get gestion(): GestionSubpedidosRepository {
    return { puestoDe: async (x) => this.buscarSub(x)?.subpedido.puestoId ?? null, bloquear: (x) => this.bloquear(x), guardarEstado: (a, b, c) => this.guardarEstado(a, b, c), listar: (f) => this.listarPorPuesto(f), vencidos: (a) => this.vencidos(a) };
  }
  async listarPorPuesto(f: FiltroSubpedidos) {
    const items = [...this.pedidos.values()].flatMap((pedido) => pedido.subpedidos.map((subpedido) => ({ pedido, subpedido })))
      .filter((x) => (!f.puestoIds || f.puestoIds.includes(x.subpedido.puestoId)) && (!f.estados || f.estados.includes(x.subpedido.estado)));
    return { items: items.slice(f.desplazamiento, f.desplazamiento + f.limite), total: items.length };
  }
  async vencidos(ahora: Date) {
    return [...this.pedidos.values()].filter((p) => p.reservaVenceEn <= ahora).flatMap((p) => p.subpedidos.map((s) => s.id));
  }
  // CierreReservaPort (misma semántica que Inventario)
  async confirmarVenta(clave: string) {
    if (this.fallarAlCerrar) throw new Error('inventario caído');
    if (this.reservas.get(clave) === 'LIBERADA') throw new Error('ReservaYaLiberada');
    this.reservas.set(clave, 'CONFIRMADA');
  }
  async liberar(clave: string) {
    if (this.fallarAlCerrar) throw new Error('inventario caído');
    if (this.reservas.get(clave) === 'RESERVADA') this.reservas.set(clave, 'LIBERADA');
  }
}

/** Unidad de trabajo en memoria: si el trabajo falla, restaura pedidos y reservas (como un ROLLBACK). */
const uowDe = (a: Almacen): UnidadDeTrabajo => ({
  async ejecutar<T>(trabajo: () => Promise<T>) {
    const pedidos = new Map(a.pedidos);
    const reservas = new Map(a.reservas);
    try {
      return await trabajo();
    } catch (e) {
      a.pedidos = pedidos;
      a.reservas = reservas;
      throw e;
    }
  },
});

const puestos: PuestosPedidosPort = {
  async personal(puestoId) {
    if (puestoId === A.id) return { usuarioIdTitular: ana.id, usuarioIdsTrabajadores: [teo.id] };
    if (puestoId === B.id) return { usuarioIdTitular: beto.id, usuarioIdsTrabajadores: [] };
    return null;
  },
  async idsDeTitular(u) { return u === ana.id ? [A.id] : u === beto.id ? [B.id] : []; },
  async idsDeTrabajador(u) { return u === teo.id ? [A.id] : []; },
};

function pedidoDe(clienteId: string, vence = new Date(AHORA.getTime() + 3_600_000), creado = AHORA): Pedido {
  const linea = (puesto: typeof A, n: number, cantidad: number, precio: number) => ({ productoId: id(500 + n), puesto, nombre: `Producto ${n}`, unidadVenta: 'KILOGRAMO', presentacion: null, cantidad, precioUnitarioCentimos: precio });
  return Pedido.crear({
    id: randomUUID(), clienteId, claveIdempotencia: randomUUID(), carritoId: randomUUID(), huellaCarrito: 'a'.repeat(64),
    lineas: [linea(A, 1, 2, 350), linea(B, 2, 1, 1999)], reservaVenceEn: vence, creadoEn: creado, generarId: randomUUID,
  }).conCodigo('PED-ABCD2345');
}

let alm: Almacen;
let pedido: Pedido;
const subDe = (p: Pedido, puestoId: string) => p.subpedidos.find((s) => s.puestoId === puestoId)!;
const reloj = { ahora: () => AHORA };
const cambiar = () => new CambiarEstadoSubpedido(uowDe(alm), alm.gestion, puestos, alm, reloj);
const estadoActual = (puestoId: string) => subDe(alm.pedidos.get(pedido.id)!, puestoId).estado;

beforeEach(() => {
  alm = new Almacen();
  pedido = pedidoDe(cliente.id);
  alm.sembrar(pedido);
});

const listarGestion = () => new ListarSubpedidosGestion(alm.gestion, puestos);

describe('Cliente: consulta y cancelación de sus pedidos', () => {
  it('consulta solo sus pedidos; uno ajeno o inexistente es 404', async () => {
    expect((await new ConsultarPedido(alm).ejecutar(cliente, pedido.id)).codigo).toBe('PED-ABCD2345');
    await expect(new ConsultarPedido(alm).ejecutar(otroCliente, pedido.id)).rejects.toBeInstanceOf(PedidoNoEncontradoError);
    await expect(new ConsultarPedido(alm).ejecutar(cliente, 'x')).rejects.toBeInstanceOf(PedidoNoEncontradoError);
    expect((await new ListarPedidos(alm).ejecutar(otroCliente)).total).toBe(0);
    await expect(new ListarPedidos(alm).ejecutar(ana)).rejects.toBeInstanceOf(ErrorProhibido);
  });

  it('cancela los puestos que aún no preparan su parte y libera solo esas reservas', async () => {
    await cambiar().ejecutar(ana, subDe(pedido, A.id).id, 'EN_PREPARACION');
    const r = await new CancelarPedido(uowDe(alm), alm, alm.gestion, alm, reloj).ejecutar(cliente, pedido.id);
    expect(subDe(r, A.id).estado).toBe('EN_PREPARACION');
    expect(subDe(r, B.id).estado).toBe('CANCELADO');
    expect(alm.reservas.get(`subpedido:${subDe(pedido, B.id).id}`)).toBe('LIBERADA');
    expect(alm.reservas.get(`subpedido:${subDe(pedido, A.id).id}`)).toBe('RESERVADA');
    expect(subDe(r, B.id).historial.at(-1)).toMatchObject({ estadoAnterior: 'ESPERANDO_PAGO', estadoNuevo: 'CANCELADO', origen: 'CLIENTE' });
  });

  it('si ningún puesto admite la cancelación: 409 y nada cambia; otro cliente: 404', async () => {
    await cambiar().ejecutar(ana, subDe(pedido, A.id).id, 'EN_PREPARACION');
    await cambiar().ejecutar(beto, subDe(pedido, B.id).id, 'EN_PREPARACION');
    await expect(new CancelarPedido(uowDe(alm), alm, alm.gestion, alm, reloj).ejecutar(cliente, pedido.id)).rejects.toBeInstanceOf(PedidoNoCancelableError);
    await expect(new CancelarPedido(uowDe(alm), alm, alm.gestion, alm, reloj).ejecutar(otroCliente, pedido.id)).rejects.toBeInstanceOf(PedidoNoEncontradoError);
  });
});

describe('Puestos: gestión aislada de su parte del pedido', () => {
  it('cada titular ve SOLO el subpedido de su puesto; el trabajador ve los de su puesto asignado; el admin, todos', async () => {
    const deAna = await listarGestion().ejecutar(ana);
    expect(deAna.datos.map((x) => x.subpedido.puestoId)).toEqual([A.id]);
    expect((await listarGestion().ejecutar(beto)).datos.map((x) => x.subpedido.puestoId)).toEqual([B.id]);
    expect((await listarGestion().ejecutar(teo)).datos.map((x) => x.subpedido.puestoId)).toEqual([A.id]);
    expect((await listarGestion().ejecutar(admin)).total).toBe(2);
    await expect(listarGestion().ejecutar(ana, { puestoId: B.id })).rejects.toBeInstanceOf(ErrorProhibido);
    await expect(listarGestion().ejecutar(cliente)).rejects.toBeInstanceOf(ErrorProhibido);
    await expect(listarGestion().ejecutar(ana, { estado: 'MIXTO' })).rejects.toBeInstanceOf(ErrorDeValidacion);
    expect((await listarGestion().ejecutar(ana, { estado: 'ACTIVOS' })).total).toBe(1);
  });

  it('recojo con pago presencial: preparar → listo → entregar confirma la venta de lo reservado', async () => {
    const sub = subDe(pedido, A.id).id;
    await cambiar().ejecutar(teo, sub, 'EN_PREPARACION'); // el trabajador asignado puede prepararlo
    await cambiar().ejecutar(teo, sub, 'LISTO_PARA_RETIRO');
    const r = await cambiar().ejecutar(ana, sub, 'ENTREGADO');
    expect(r.subpedido.estado).toBe('ENTREGADO');
    expect(r.subpedido.historial.map((h) => h.estadoNuevo)).toEqual(['ESPERANDO_PAGO', 'EN_PREPARACION', 'LISTO_PARA_RETIRO', 'ENTREGADO']);
    expect(r.subpedido.historial.at(-1)).toMatchObject({ actorId: ana.id, origen: 'PUESTO' });
    expect(alm.reservas.get(`subpedido:${sub}`)).toBe('CONFIRMADA');
    expect(estadoActual(B.id)).toBe('ESPERANDO_PAGO'); // el otro puesto no cambia
  });

  it('un comerciante no puede tocar el subpedido de otro puesto (403) y nada cambia', async () => {
    await expect(cambiar().ejecutar(beto, subDe(pedido, A.id).id, 'EN_PREPARACION')).rejects.toBeInstanceOf(ErrorProhibido);
    expect(estadoActual(A.id)).toBe('ESPERANDO_PAGO');
  });

  it('el trabajador no cancela; cliente y administrador no gestionan; PAGO_APROBADO y EXPIRADO no se fijan a mano', async () => {
    const sub = subDe(pedido, A.id).id;
    await expect(cambiar().ejecutar(teo, sub, 'CANCELADO')).rejects.toBeInstanceOf(ErrorProhibido);
    await expect(cambiar().ejecutar(cliente, sub, 'EN_PREPARACION')).rejects.toBeInstanceOf(ErrorProhibido);
    await expect(cambiar().ejecutar(admin, sub, 'EN_PREPARACION')).rejects.toBeInstanceOf(ErrorProhibido);
    await expect(cambiar().ejecutar(ana, sub, 'PAGO_APROBADO')).rejects.toBeInstanceOf(ErrorProhibido);
    await expect(cambiar().ejecutar(ana, sub, 'EXPIRADO')).rejects.toBeInstanceOf(ErrorProhibido);
    await expect(cambiar().ejecutar(ana, sub, 'NUEVO')).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(cambiar().ejecutar(ana, id(999), 'EN_PREPARACION')).rejects.toBeInstanceOf(SubpedidoNoEncontradoError);
    expect(estadoActual(A.id)).toBe('ESPERANDO_PAGO');
  });

  it('no se saltan etapas: entregar sin preparar es 409', async () => {
    await expect(cambiar().ejecutar(ana, subDe(pedido, A.id).id, 'ENTREGADO')).rejects.toBeInstanceOf(TransicionEstadoInvalidaError);
  });

  it('cancelar por el titular libera la reserva; un fallo del inventario revierte también el estado', async () => {
    const sub = subDe(pedido, A.id).id;
    alm.fallarAlCerrar = true;
    await expect(cambiar().ejecutar(ana, sub, 'CANCELADO')).rejects.toThrow('inventario caído');
    expect(estadoActual(A.id)).toBe('ESPERANDO_PAGO');
    expect(alm.reservas.get(`subpedido:${sub}`)).toBe('RESERVADA');
    alm.fallarAlCerrar = false;
    await cambiar().ejecutar(ana, sub, 'CANCELADO');
    expect(alm.reservas.get(`subpedido:${sub}`)).toBe('LIBERADA');
  });
});

describe('Expiración de pedidos no recogidos', () => {
  it('expira los subpedidos activos vencidos (no los entregados) y libera sus reservas', async () => {
    const vencido = pedidoDe(cliente.id, new Date(AHORA.getTime() - 1), new Date(AHORA.getTime() - 86_400_000));
    alm.sembrar(vencido);
    const subA = subDe(vencido, A.id).id;
    const subB = subDe(vencido, B.id).id;
    // B ya se entregó antes del vencimiento: no se toca.
    await cambiar().ejecutar(beto, subB, 'EN_PREPARACION');
    await cambiar().ejecutar(beto, subB, 'LISTO_PARA_RETIRO');
    await cambiar().ejecutar(beto, subB, 'ENTREGADO');
    const r = await new ExpirarPedidosVencidos(uowDe(alm), alm.gestion, alm, reloj).ejecutar();
    expect(r.expirados).toBe(1);
    expect(subDe(alm.pedidos.get(vencido.id)!, A.id).estado).toBe('EXPIRADO');
    expect(alm.reservas.get(`subpedido:${subA}`)).toBe('LIBERADA');
    expect(alm.reservas.get(`subpedido:${subB}`)).toBe('CONFIRMADA');
    expect(estadoActual(A.id)).toBe('ESPERANDO_PAGO'); // el pedido vigente no expira
    expect((await new ExpirarPedidosVencidos(uowDe(alm), alm.gestion, alm, reloj).ejecutar()).expirados).toBe(0); // idempotente
  });
});

describe('Pago en línea (Mercado Pago, solo entorno de prueba)', () => {
  const conPagoEnCurso = (enCurso: boolean) => new CambiarEstadoSubpedido(uowDe(alm), alm.gestion, puestos, alm, reloj, { hayPagoEnCurso: async () => enCurso });
  const fachada = () => new PedidosParaPagos(alm, alm.gestion, alm, reloj);

  it('con un pago en línea en curso ningún puesto lo pasa a preparación como si fuera a cobrarse al recoger (409)', async () => {
    const sub = subDe(pedido, A.id).id;
    await expect(conPagoEnCurso(true).ejecutar(ana, sub, 'EN_PREPARACION')).rejects.toBeInstanceOf(PagoEnLineaEnCursoError);
    expect(estadoActual(A.id)).toBe('ESPERANDO_PAGO');
    // Cancelar sigue permitido (si luego se aprueba el pago, Pagos devuelve el dinero).
    expect((await conPagoEnCurso(true).ejecutar(ana, sub, 'CANCELADO')).subpedido.estado).toBe('CANCELADO');
    expect((await conPagoEnCurso(false).ejecutar(beto, subDe(pedido, B.id).id, 'EN_PREPARACION')).subpedido.estado).toBe('EN_PREPARACION');
  });

  it('aprobarPago pasa TODOS los puestos a PAGO_APROBADO (origen PAGO) y después cada puesto prepara su parte', async () => {
    expect(await fachada().aprobarPago(pedido.id)).toEqual({ aprobado: true });
    expect([estadoActual(A.id), estadoActual(B.id)]).toEqual(['PAGO_APROBADO', 'PAGO_APROBADO']);
    expect(subDe(alm.pedidos.get(pedido.id)!, A.id).historial.at(-1)).toMatchObject({ origen: ORIGEN_PAGO, actorId: null, estadoNuevo: 'PAGO_APROBADO' });
    // Idempotente: una segunda aprobación no cambia nada.
    expect(await fachada().aprobarPago(pedido.id)).toEqual({ aprobado: false, motivo: 'PEDIDO_NO_PAGABLE' });
    // Ya pagado, la guarda no aplica (no viene de ESPERANDO_PAGO).
    expect((await conPagoEnCurso(true).ejecutar(ana, subDe(pedido, A.id).id, 'EN_PREPARACION')).subpedido.estado).toBe('EN_PREPARACION');
    expect(alm.reservas.get(`subpedido:${subDe(pedido, A.id).id}`)).toBe('RESERVADA');
  });

  it('no aprueba si la reserva venció o si un puesto ya lo tocó; anularPorPago libera solo lo que esperaba', async () => {
    const vencido = pedidoDe(cliente.id, new Date(AHORA.getTime() - 1), new Date(AHORA.getTime() - 3_600_000));
    alm.sembrar(vencido);
    expect(await fachada().aprobarPago(vencido.id)).toEqual({ aprobado: false, motivo: 'RESERVA_VENCIDA' });
    expect(subDe(alm.pedidos.get(vencido.id)!, A.id).estado).toBe('ESPERANDO_PAGO');

    await cambiar().ejecutar(ana, subDe(pedido, A.id).id, 'EN_PREPARACION');
    expect(await fachada().aprobarPago(pedido.id)).toEqual({ aprobado: false, motivo: 'PEDIDO_NO_PAGABLE' });
    expect(estadoActual(B.id)).toBe('ESPERANDO_PAGO');
    expect(await fachada().anularPorPago(pedido.id)).toBe(1);
    expect([estadoActual(A.id), estadoActual(B.id)]).toEqual(['EN_PREPARACION', 'CANCELADO']);
    expect(alm.reservas.get(`subpedido:${subDe(pedido, B.id).id}`)).toBe('LIBERADA');
    expect(alm.reservas.get(`subpedido:${subDe(pedido, A.id).id}`)).toBe('RESERVADA');
    expect(await fachada().anularPorPago(pedido.id)).toBe(0);
    expect(await fachada().aprobarPago(id(999))).toEqual({ aprobado: false, motivo: 'PEDIDO_NO_ENCONTRADO' });
  });
});
