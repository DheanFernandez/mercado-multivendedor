import { Body, Controller, Get, Inject, Param, Patch, Post, Query, Res } from '@nestjs/common';
import type { Actor } from '../../../shared/domain/actor.js';
import { ActorRequerido } from '../../../shared/http/actor.js';
import type { SubpedidoConPedido } from '../application/ports/gestion.ports.js';
import type { ResumenPedido } from '../application/ports/pedido.repository.js';
import { CrearPedido } from '../application/use-cases/crear-pedido.use-case.js';
import { CambiarEstadoSubpedido, CancelarPedido, ConsultarPedido, ListarPedidos, ListarSubpedidosGestion } from '../application/use-cases/gestion-pedidos.use-cases.js';
import type { Pedido } from '../domain/pedido.entity.js';
import type { Subpedido } from '../domain/subpedido.entity.js';

/** Céntimos enteros → texto exacto «12.50» (la interfaz nunca opera con importes). */
export const importe = (c: number) => `${Math.trunc(c / 100)}.${String(c % 100).padStart(2, '0')}`;

/**
 * Checkout mínimo (2026-11-30): una sola modalidad y un solo método. El pago NO se registra en línea: el puesto marca
 * ENTREGADO al entregar y cobrar. Ninguna respuesta afirma que un pedido esté pagado antes de eso.
 */
export const MODALIDAD = 'RECOJO_EN_PUESTO';
export const METODO_PAGO = 'PRESENCIAL_AL_RECOGER';

const vistaSubpedido = (s: Subpedido) => ({
  id: s.id,
  puesto: { id: s.puestoId, codigo: s.puesto.codigo, nombre: s.puesto.nombre },
  estado: s.estado,
  /** COBRADO_EN_PUESTO solo cuando el puesto registró la entrega; mientras tanto el pago está pendiente. */
  pago: s.estado === 'ENTREGADO' ? 'COBRADO_EN_PUESTO' : s.estado === 'CANCELADO' || s.estado === 'EXPIRADO' ? 'SIN_COBRO' : 'PENDIENTE_EN_PUESTO',
  subtotal: importe(s.subtotalCentimos),
  lineas: s.lineas.map((l) => ({
    productoId: l.productoId,
    nombre: l.nombre,
    unidadVenta: l.unidadVenta,
    presentacion: l.presentacion,
    cantidad: l.cantidad,
    precioUnitario: importe(l.precioUnitarioCentimos),
    subtotal: importe(l.subtotalCentimos),
  })),
  historial: s.historial.map((h) => ({ estadoAnterior: h.estadoAnterior, estadoNuevo: h.estadoNuevo, origen: h.origen, creadoEn: h.creadoEn })),
});

export const vistaPedido = (p: Pedido) => ({
  id: p.id,
  codigo: p.codigo,
  creadoEn: p.creadoEn,
  recogerAntesDe: p.reservaVenceEn,
  estadoGeneral: p.estadoGeneral,
  modalidad: MODALIDAD,
  metodoPago: METODO_PAGO,
  total: importe(p.totalCentimos),
  subpedidos: p.subpedidos.map(vistaSubpedido),
});

const vistaResumen = (r: ResumenPedido) => ({
  id: r.id,
  codigo: r.codigo,
  creadoEn: r.creadoEn,
  estadoGeneral: r.estadoGeneral,
  total: importe(r.totalCentimos),
  puestos: r.cantidadSubpedidos,
});

/** Lo que ve el puesto: SOLO su parte, identificada por el código del pedido (sin datos personales del cliente). */
const vistaGestion = ({ pedido, subpedido }: SubpedidoConPedido) => ({
  ...vistaSubpedido(subpedido),
  pedido: { id: pedido.id, codigo: pedido.codigo, creadoEn: pedido.creadoEn, recogerAntesDe: pedido.reservaVenceEn, modalidad: MODALIDAD, metodoPago: METODO_PAGO },
});

const num = (v?: string) => (v === undefined ? undefined : Number(v));

/** Adaptador de entrada: traduce HTTP ↔ casos de uso. La autorización (rol y propiedad) vive en los casos de uso. */
@Controller('api/v1')
export class PedidosController {
  constructor(
    @Inject(CrearPedido) private readonly crear: CrearPedido,
    @Inject(ConsultarPedido) private readonly consultar: ConsultarPedido,
    @Inject(ListarPedidos) private readonly listar: ListarPedidos,
    @Inject(CancelarPedido) private readonly cancelar: CancelarPedido,
    @Inject(ListarSubpedidosGestion) private readonly listarGestion: ListarSubpedidosGestion,
    @Inject(CambiarEstadoSubpedido) private readonly cambiarEstado: CambiarEstadoSubpedido,
  ) {}

  /** Confirma el carrito como pedido (201) o devuelve el ya creado con la misma clave (200, sin reservar otra vez). */
  @Post('pedidos')
  async crearPedido(
    @Body() cuerpo: { claveIdempotencia?: unknown; totalEsperado?: unknown },
    @ActorRequerido() actor: Actor,
    @Res({ passthrough: true }) res: { status(c: number): unknown },
  ) {
    const { pedido, creado } = await this.crear.ejecutar(actor, { claveIdempotencia: cuerpo?.claveIdempotencia, totalEsperado: cuerpo?.totalEsperado });
    if (!creado) res.status(200);
    return vistaPedido(pedido);
  }

  @Get('pedidos')
  async misPedidos(@ActorRequerido() actor: Actor, @Query('pagina') pagina?: string, @Query('limite') limite?: string) {
    const r = await this.listar.ejecutar(actor, { pagina: num(pagina), limite: num(limite) });
    return { ...r, datos: r.datos.map(vistaResumen) };
  }

  @Get('pedidos/:id')
  async miPedido(@Param('id') id: string, @ActorRequerido() actor: Actor) {
    return vistaPedido(await this.consultar.ejecutar(actor, id));
  }

  /** El cliente cancela lo que ningún puesto empezó a preparar; libera esas reservas. */
  @Post('pedidos/:id/cancelacion')
  async cancelarPedido(@Param('id') id: string, @ActorRequerido() actor: Actor) {
    return vistaPedido(await this.cancelar.ejecutar(actor, id));
  }

  /** Pedidos recibidos por los puestos del actor (titular, trabajador asignado o administrador en lectura). */
  @Get('subpedidos')
  async recibidos(
    @ActorRequerido() actor: Actor,
    @Query('estado') estado?: string,
    @Query('puestoId') puestoId?: string,
    @Query('pagina') pagina?: string,
    @Query('limite') limite?: string,
  ) {
    const r = await this.listarGestion.ejecutar(actor, { estado, puestoId, pagina: num(pagina), limite: num(limite) });
    return { ...r, datos: r.datos.map(vistaGestion) };
  }

  @Patch('subpedidos/:id/estado')
  async estado(@Param('id') id: string, @Body() cuerpo: { estado?: unknown }, @ActorRequerido() actor: Actor) {
    return vistaGestion(await this.cambiarEstado.ejecutar(actor, id, cuerpo?.estado));
  }
}
