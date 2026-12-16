import { EstadoSubpedido } from '../../domain/estado-subpedido.js';
import type { Pedido } from '../../domain/pedido.entity.js';
import type { Subpedido } from '../../domain/subpedido.entity.js';
import type { CierreReservaPort, GestionSubpedidosRepository } from '../ports/gestion.ports.js';
import type { PedidoRepository } from '../ports/pedido.repository.js';
import type { RelojPort } from '../ports/reloj.port.js';
import { claveReservaSubpedido } from './crear-pedido.use-case.js';

const E = EstadoSubpedido;
/** Origen de las transiciones que provoca el módulo Pagos (historial del subpedido). */
export const ORIGEN_PAGO = 'PAGO';

/** Lo que Pagos necesita saber de un pedido: importes en céntimos enteros, plazo de la reserva y estado de cada puesto. */
export interface PedidoParaPago {
  id: string;
  codigo: string;
  clienteId: string;
  totalCentimos: number;
  reservaVenceEn: Date;
  subpedidos: { id: string; puestoId: string; puestoCodigo: string; puestoNombre: string; estado: EstadoSubpedido; subtotalCentimos: number }[];
}

export type ResultadoAprobacion = { aprobado: true } | { aprobado: false; motivo: 'RESERVA_VENCIDA' | 'PEDIDO_NO_PAGABLE' | 'PEDIDO_NO_ENCONTRADO' };

const vista = (p: Pedido): PedidoParaPago => ({
  id: p.id,
  codigo: p.codigo ?? '',
  clienteId: p.clienteId,
  totalCentimos: p.totalCentimos,
  reservaVenceEn: p.reservaVenceEn,
  subpedidos: p.subpedidos.map((s) => ({ id: s.id, puestoId: s.puestoId, puestoCodigo: s.puesto.codigo, puestoNombre: s.puesto.nombre, estado: s.estado, subtotalCentimos: s.subtotalCentimos })),
});

const ultimo = (s: Subpedido) => s.historial[s.historial.length - 1]!;

/**
 * API pública de Pedidos para el módulo Pagos (como la del Carrito para Pedidos). Pagos no toca tablas de Pedidos: lee el
 * pedido y pide transiciones aquí, de modo que estados, historial y reservas siguen las mismas reglas que el resto.
 * `aprobarPago` y `anularPorPago` deben ejecutarse dentro de la unidad de trabajo del llamador (misma transacción que el pago).
 */
export class PedidosParaPagos {
  constructor(
    private readonly pedidos: PedidoRepository,
    private readonly gestion: GestionSubpedidosRepository,
    private readonly reservas: CierreReservaPort,
    private readonly reloj: RelojPort,
  ) {}

  /** Pedido del cliente (null si no existe o es de otro cliente). */
  async paraCliente(clienteId: string, pedidoId: string): Promise<PedidoParaPago | null> {
    const p = await this.pedidos.buscarPorId(clienteId, pedidoId);
    return p ? vista(p) : null;
  }

  /** Uso interno del sistema (webhook, conciliación): sin filtro de cliente. */
  async porId(pedidoId: string): Promise<PedidoParaPago | null> {
    const p = await this.pedidos.buscarPorIdInterno(pedidoId);
    return p ? vista(p) : null;
  }

  /**
   * El pago del pedido fue APROBADO por la pasarela. Bloquea los subpedidos (en orden de id, como el resto de casos de uso)
   * y solo si TODOS siguen esperando el pago y la reserva sigue vigente los pasa a PAGO_APROBADO. Si no (la reserva venció,
   * el cliente canceló o un puesto lo canceló), no aprueba nada: el llamador debe devolver el dinero (compensación).
   */
  async aprobarPago(pedidoId: string): Promise<ResultadoAprobacion> {
    const pedido = await this.pedidos.buscarPorIdInterno(pedidoId);
    if (!pedido) return { aprobado: false, motivo: 'PEDIDO_NO_ENCONTRADO' };
    const ahora = this.reloj.ahora();
    const bloqueados: Subpedido[] = [];
    for (const { id } of [...pedido.subpedidos].sort((a, b) => (a.id < b.id ? -1 : 1))) {
      const actual = await this.gestion.bloquear(id);
      if (!actual) return { aprobado: false, motivo: 'PEDIDO_NO_PAGABLE' };
      bloqueados.push(actual.subpedido);
    }
    if (pedido.reservaVenceEn.getTime() <= ahora.getTime()) return { aprobado: false, motivo: 'RESERVA_VENCIDA' };
    if (bloqueados.some((s) => s.estado !== E.ESPERANDO_PAGO)) return { aprobado: false, motivo: 'PEDIDO_NO_PAGABLE' };
    for (const s of bloqueados) {
      const nuevo = s.transicionar(E.PAGO_APROBADO, { origen: ORIGEN_PAGO, actorId: null, creadoEn: ahora });
      await this.gestion.guardarEstado(s.id, nuevo.estado, ultimo(nuevo));
    }
    return { aprobado: true };
  }

  /**
   * Compensación de un pago aprobado que no se pudo aplicar: los subpedidos que aún esperan el pago se cancelan y liberan
   * su reserva (el dinero se devuelve aparte, con un reembolso). Devuelve cuántos se cancelaron. Idempotente.
   */
  async anularPorPago(pedidoId: string): Promise<number> {
    const pedido = await this.pedidos.buscarPorIdInterno(pedidoId);
    if (!pedido) return 0;
    const ahora = this.reloj.ahora();
    let n = 0;
    for (const { id } of [...pedido.subpedidos].sort((a, b) => (a.id < b.id ? -1 : 1))) {
      const actual = await this.gestion.bloquear(id);
      if (!actual || actual.subpedido.estado !== E.ESPERANDO_PAGO) continue;
      const nuevo = actual.subpedido.transicionar(E.CANCELADO, { origen: ORIGEN_PAGO, actorId: null, creadoEn: ahora });
      await this.gestion.guardarEstado(id, nuevo.estado, ultimo(nuevo));
      await this.reservas.liberar(claveReservaSubpedido(id), 'PAGO_NO_APLICABLE');
      n++;
    }
    return n;
  }
}
