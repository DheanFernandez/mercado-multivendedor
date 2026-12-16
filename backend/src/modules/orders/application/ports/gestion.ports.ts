import type { EstadoSubpedido } from '../../domain/estado-subpedido.js';
import type { Pedido } from '../../domain/pedido.entity.js';
import type { EntradaHistorial, Subpedido } from '../../domain/subpedido.entity.js';

/** Un subpedido con los datos de su pedido que necesita el puesto (sin datos de otros puestos). */
export interface SubpedidoConPedido {
  pedido: Pedido;
  subpedido: Subpedido;
}

export interface FiltroSubpedidos {
  /** undefined: todos (solo el administrador, lectura). */
  puestoIds?: string[];
  estados?: EstadoSubpedido[];
  /** `antiguos`: cola de atención (el que espera desde antes, primero). Por defecto, los más recientes primero. */
  orden?: 'antiguos' | 'recientes';
  limite: number;
  desplazamiento: number;
}

/**
 * Gestión de subpedidos por los puestos (checkout mínimo, 2026-11-30). Puerto APARTE de `PedidoRepository` (de la rama
 * de pedidos) para no cambiar su contrato. `bloquear` y `guardarEstado` solo dentro de una unidad de trabajo.
 */
export interface GestionSubpedidosRepository {
  /** Puesto de un subpedido (inmutable: lo protege un trigger), sin bloquear; null si no existe. Para autorizar ANTES de la unidad. */
  puestoDe(subpedidoId: string): Promise<string | null>;
  /** Bloquea la fila del subpedido (FOR UPDATE) y devuelve el subpedido con su pedido; null si no existe. */
  bloquear(subpedidoId: string): Promise<SubpedidoConPedido | null>;
  /** Cambia SOLO el estado e inserta la entrada de historial (la tabla de historial es de solo inserción). */
  guardarEstado(subpedidoId: string, estado: EstadoSubpedido, entrada: EntradaHistorial): Promise<void>;
  /** Del pedido más reciente al más antiguo. */
  listar(f: FiltroSubpedidos): Promise<{ items: SubpedidoConPedido[]; total: number }>;
  /** Subpedidos activos (pendiente, en preparación o listo) cuyo pedido venció a `ahora`. */
  vencidos(ahora: Date, lote: number): Promise<string[]>;
}

export const GESTION_SUBPEDIDOS_REPOSITORY = Symbol('GESTION_SUBPEDIDOS_REPOSITORY');

/** Puerto hacia Comerciantes y puestos: quién es titular y quién trabaja en cada puesto. */
export interface PuestosPedidosPort {
  /** null si el puesto no existe. */
  personal(puestoId: string): Promise<{ usuarioIdTitular: string; usuarioIdsTrabajadores: string[] } | null>;
  idsDeTitular(usuarioId: string): Promise<string[]>;
  idsDeTrabajador(usuarioId: string): Promise<string[]>;
}

export const PUESTOS_PEDIDOS_PORT = Symbol('PUESTOS_PEDIDOS_PORT');

/** Puerto hacia Inventario para cerrar la reserva de un subpedido. Dentro de una unidad comparte su transacción. */
export interface CierreReservaPort {
  /** Venta efectiva: baja físico y reservado. Reserva ya liberada (p. ej. vencida) ⇒ 409. */
  confirmarVenta(claveOperacion: string): Promise<void>;
  /** Devuelve las unidades al disponible. Idempotente. */
  liberar(claveOperacion: string, motivo: string): Promise<void>;
}

export const CIERRE_RESERVA_PORT = Symbol('CIERRE_RESERVA_PORT');
