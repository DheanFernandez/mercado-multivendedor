import { cantidadParaUnidad } from '../../../shared/domain/cantidad.js';
import { ErrorDeValidacion } from '../../../shared/domain/errors.js';
import { Precio } from '../../../shared/domain/precio.js';
import type { TipoPromocion } from './aplicar-promociones.js';

export const TIPOS: readonly TipoPromocion[] = ['PRECIO_OFERTA', 'REGALO', 'DESCUENTO_OTRO'];
export const MAX_COMPRA_MINIMA = 10_000;
export const MAX_PORCENTAJE = 90;

export interface ProductoDePromocion {
  productoId: string;
  puestoId: string;
  unidadVenta: string;
  nombre: string;
  precioCentimos: number;
}

/** Lo que se guarda de una promoción ya validada (importes en céntimos, cantidades exactas). */
export interface PromocionValidada {
  tipo: TipoPromocion;
  precioOfertaCentimos: number | null;
  compraMinima: number | null;
  productoBeneficioId: string | null;
  cantidadRegalo: number | null;
  porcentajeDescuento: number | null;
  vigenteHasta: Date | null;
}

const soles = (c: number) => `S/ ${Math.trunc(c / 100)}.${String(c % 100).padStart(2, '0')}`;

/**
 * Valida la promoción de un producto. Reglas que mantienen la oferta honesta y sencilla de entender:
 * - el precio de oferta es MENOR que el precio actual;
 * - el regalo y el descuento se dan sobre productos del MISMO puesto (el regalo puede ser el mismo producto: «lleva 2, el tercero gratis»);
 * - las cantidades respetan la unidad de cada producto (kilos con decimales; unidades, enteras);
 * - el descuento va de 1 % a 90 %;
 * - la fecha de fin, si se indica, es futura.
 */
export function validarPromocion(
  datos: Record<string, unknown>,
  producto: ProductoDePromocion,
  beneficio: ProductoDePromocion | null,
  ahora: Date,
): PromocionValidada {
  const tipo = datos['tipo'];
  if (typeof tipo !== 'string' || !(TIPOS as readonly string[]).includes(tipo)) throw new ErrorDeValidacion(`El tipo de promoción debe ser uno de: ${TIPOS.join(', ')}.`);
  const t = tipo as TipoPromocion;

  let vigenteHasta: Date | null = null;
  const hasta = datos['vigenteHasta'];
  if (hasta !== undefined && hasta !== null && hasta !== '') {
    const f = typeof hasta === 'string' ? new Date(hasta) : null;
    if (!f || Number.isNaN(f.getTime())) throw new ErrorDeValidacion('La fecha de fin de la promoción no es válida.');
    if (f.getTime() <= ahora.getTime()) throw new ErrorDeValidacion('La fecha de fin de la promoción debe ser futura.');
    vigenteHasta = f;
  }
  const vacia: PromocionValidada = { tipo: t, precioOfertaCentimos: null, compraMinima: null, productoBeneficioId: null, cantidadRegalo: null, porcentajeDescuento: null, vigenteHasta };

  if (t === 'PRECIO_OFERTA') {
    const oferta = Precio.desde(datos['precioOferta']);
    if (oferta.centimos >= producto.precioCentimos) throw new ErrorDeValidacion(`El precio de oferta debe ser menor que el precio actual (${soles(producto.precioCentimos)}).`);
    return { ...vacia, precioOfertaCentimos: oferta.centimos };
  }

  // REGALO y DESCUENTO_OTRO dependen de una compra mínima del producto y de otro (o el mismo) producto del puesto.
  const compraMinima = cantidadParaUnidad(datos['compraMinima'], producto.unidadVenta, { maximo: MAX_COMPRA_MINIMA });
  if (!beneficio) throw new ErrorDeValidacion(t === 'REGALO' ? 'Elija el producto que se regala.' : 'Elija el producto que llevará el descuento.');
  if (beneficio.puestoId !== producto.puestoId) throw new ErrorDeValidacion('El producto elegido debe ser de su mismo puesto.');

  if (t === 'REGALO') {
    const cantidadRegalo = cantidadParaUnidad(datos['cantidadRegalo'], beneficio.unidadVenta, { maximo: MAX_COMPRA_MINIMA });
    return { ...vacia, compraMinima, productoBeneficioId: beneficio.productoId, cantidadRegalo };
  }

  if (beneficio.productoId === producto.productoId) throw new ErrorDeValidacion('El descuento debe ser en otro producto distinto del que activa la promoción.');
  const pct = datos['porcentajeDescuento'];
  if (typeof pct !== 'number' || !Number.isInteger(pct) || pct < 1 || pct > MAX_PORCENTAJE) throw new ErrorDeValidacion(`El descuento debe ser un porcentaje entero entre 1 y ${MAX_PORCENTAJE}.`);
  return { ...vacia, compraMinima, productoBeneficioId: beneficio.productoId, porcentajeDescuento: pct };
}
