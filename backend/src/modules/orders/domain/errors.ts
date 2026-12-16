import { ErrorDeConflicto, ErrorNoEncontrado } from '../../../shared/domain/errors.js';
import type { EstadoSubpedido } from './estado-subpedido.js';

/** El carrito no tiene líneas: no hay nada que convertir en pedido (FR-008). */
export class CarritoVacioError extends ErrorDeConflicto {
  constructor() {
    super('El carrito está vacío.');
  }
}

/** El carrito tiene productos que ya no se pueden comprar: se rechaza en bloque sin crear nada (FR-008, CA-O8). */
export class LineasNoVigentesError extends ErrorDeConflicto {
  constructor(readonly productoIds: readonly string[]) {
    super('El carrito tiene productos que ya no están disponibles.');
  }
}

/**
 * Lo leído de la persistencia no forma un pedido coherente (importes que no cuadran, historial roto, …). Es un fallo
 * INESPERADO (dato corrupto o defecto): a propósito no hereda de `ErrorDeDominio`, para que no se traduzca a un 4xx.
 */
export class ReconstitucionInvalidaError extends Error {
  constructor(mensaje: string, opciones?: { cause?: unknown }) {
    super(`Pedido persistido incoherente: ${mensaje}`, opciones);
    this.name = 'ReconstitucionInvalidaError';
  }
}

/** Transición de estado fuera del diagrama aprobado (C4 N4 §3; FR-019, CA-O19). */
export class TransicionEstadoInvalidaError extends ErrorDeConflicto {
  constructor(readonly desde: EstadoSubpedido, readonly hacia: string) {
    super(`No se puede pasar de ${desde} a ${hacia}.`);
  }
}

/** El total que vio el cliente no coincide con el calculado en el servidor (cambió un precio): no se crea nada (409). */
export class PreciosCambiaronError extends ErrorDeConflicto {
  constructor(readonly totalActualCentimos: number) {
    super('Los precios cambiaron desde que revisó su carrito. Revise el nuevo total y confirme otra vez.');
  }
}

/** El pedido no existe o es de otro cliente (no se revela cuál de las dos: 404). */
export class PedidoNoEncontradoError extends ErrorNoEncontrado {
  constructor() {
    super('Pedido no encontrado.');
  }
}

export class SubpedidoNoEncontradoError extends ErrorNoEncontrado {
  constructor() {
    super('Pedido del puesto no encontrado.');
  }
}

/** Ningún puesto del pedido admite ya la cancelación del cliente (lo están preparando o ya terminó). */
export class PedidoNoCancelableError extends ErrorDeConflicto {
  constructor() {
    super('Este pedido ya no se puede cancelar: los puestos lo están preparando o ya terminó.');
  }
}

/** El puesto intenta preparar un pedido cuyo pago en línea aún no confirma la pasarela (ADR-005 §5.4). */
export class PagoEnLineaEnCursoError extends ErrorDeConflicto {
  constructor() {
    super('El pedido espera la confirmación del pago en línea: podrá prepararlo cuando el pago esté aprobado.');
  }
}
