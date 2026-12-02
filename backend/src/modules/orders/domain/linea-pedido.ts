import { cantidadParaUnidad, subtotalCentimos } from '../../../shared/domain/cantidad.js';
import { ErrorDeValidacion } from '../../../shared/domain/errors.js';

export const MAX_CANTIDAD_LINEA = 10_000;
/** 99 999 999.99 en céntimos (coincide con NUMERIC(10,2) y con el Precio compartido). */
export const MAX_PRECIO_CENTIMOS = 9_999_999_999;

/** Línea tal como llega desde el carrito, ya con los datos vigentes del catálogo. */
export interface LineaNueva {
  productoId: string;
  puesto: { id: string; codigo: string; nombre: string };
  nombre: string;
  unidadVenta: string;
  presentacion: string | null;
  cantidad: number;
  /** Precio efectivo cobrado por unidad (con la promoción aplicada); 0 en un regalo. */
  precioUnitarioCentimos: number;
  /** Precio de lista antes de la promoción (null: sin promoción). */
  precioListaCentimos?: number | null;
  /** Texto de la promoción aplicada, tal como la vio el cliente. */
  promocion?: string | null;
  /** Línea entregada sin costo como parte de una promoción. */
  esRegalo?: boolean;
}

export function textoObligatorio(v: unknown, que: string): string {
  if (typeof v !== 'string' || v.trim() === '') throw new ErrorDeValidacion(`${que} es obligatorio.`);
  return v;
}

/** Línea del pedido: instantánea inmutable con el precio vigente al crear (FR-009). Importes en céntimos enteros. */
export class LineaPedido {
  readonly subtotalCentimos: number;

  private constructor(
    readonly id: string,
    readonly productoId: string,
    readonly nombre: string,
    readonly unidadVenta: string,
    readonly presentacion: string | null,
    readonly cantidad: number,
    readonly precioUnitarioCentimos: number,
    readonly precioListaCentimos: number | null,
    readonly promocion: string | null,
    readonly esRegalo: boolean,
  ) {
    // precio × cantidad exacto (la cantidad admite hasta 3 decimales en kg y L), redondeado al céntimo: la misma regla del CHECK de la base.
    this.subtotalCentimos = subtotalCentimos(precioUnitarioCentimos, cantidad);
    Object.freeze(this);
  }

  static crear(id: string, l: LineaNueva): LineaPedido {
    textoObligatorio(id, 'El identificador de la línea');
    textoObligatorio(l.productoId, 'El producto');
    textoObligatorio(l.nombre, 'El nombre del producto');
    textoObligatorio(l.unidadVenta, 'La unidad de venta');
    if (l.presentacion !== null) textoObligatorio(l.presentacion, 'La presentación');
    // Mayor que cero y hasta 10 000; peso y volumen admiten 3 decimales, el resto de unidades solo enteros.
    cantidadParaUnidad(l.cantidad, l.unidadVenta, { maximo: MAX_CANTIDAD_LINEA });
    const regalo = l.esRegalo === true;
    const minimo = regalo ? 0 : 1;
    if (!Number.isInteger(l.precioUnitarioCentimos) || l.precioUnitarioCentimos < minimo || l.precioUnitarioCentimos > MAX_PRECIO_CENTIMOS || (regalo && l.precioUnitarioCentimos !== 0)) {
      throw new ErrorDeValidacion(regalo ? 'Un regalo no tiene costo.' : 'El precio unitario debe ser un importe entero en céntimos entre 1 y 9999999999.');
    }
    const lista = l.precioListaCentimos ?? null;
    if (lista !== null && (!Number.isInteger(lista) || lista < 1 || lista > MAX_PRECIO_CENTIMOS)) throw new ErrorDeValidacion('El precio de lista no es válido.');
    if (!regalo && lista !== null && lista <= l.precioUnitarioCentimos) throw new ErrorDeValidacion('Una promoción debe rebajar el precio de lista.');
    const promocion = l.promocion ?? null;
    if (promocion !== null) textoObligatorio(promocion, 'La promoción');
    if (regalo && promocion === null) throw new ErrorDeValidacion('Un regalo debe indicar la promoción que lo origina.');
    return new LineaPedido(id, l.productoId, l.nombre, l.unidadVenta, l.presentacion, l.cantidad, l.precioUnitarioCentimos, lista, promocion, regalo);
  }
}
