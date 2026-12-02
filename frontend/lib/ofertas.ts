import { formatearCantidad } from "@/lib/cantidades";
import type { OfertaPublica } from "@/lib/tipos";

/**
 * Lo que ve el cliente de una promoción, en palabras sencillas. Hay tres clases:
 *  - precio de oferta: el precio rebajado (con el original tachado);
 *  - regalo: «Lleva 2 kg y llévate 1 kg de Mango Kent gratis»;
 *  - descuento en otro producto: «Lleva 3 kg y el Mango Kent tiene 20 % de descuento».
 */
export const esOfertaDePrecio = (o: OfertaPublica | undefined | null): o is OfertaPublica & { precioOferta: string } => !!o && o.tipo === "PRECIO_OFERTA" && !!o.precioOferta;

/** Etiqueta corta para la insignia de la tarjeta («-19 %», «Regalo», «Descuento»). */
export function etiquetaOferta(o: OfertaPublica): string {
  if (o.tipo === "PRECIO_OFERTA") return o.porcentajeAhorro ? `-${o.porcentajeAhorro} %` : "Oferta";
  return o.tipo === "REGALO" ? "Regalo" : "Descuento";
}

/** Frase completa; `unidad` es la unidad de venta del producto que activa la promoción. */
export function textoOferta(o: OfertaPublica, unidad: string): string {
  if (o.tipo === "PRECIO_OFERTA") return "Precio de oferta";
  const lleva = o.compraMinima !== undefined ? `Lleva ${formatearCantidad(o.compraMinima, unidad)}` : "Lleva más";
  const otro = o.beneficio?.nombre ?? "otro producto";
  if (o.tipo === "REGALO") return `${lleva} y llévate ${formatearCantidad(o.cantidadRegalo ?? 1, o.beneficio?.unidadVenta)} de ${otro} gratis`;
  return `${lleva} y ${otro} tiene ${o.porcentajeDescuento ?? 0} % de descuento`;
}

/** «Hasta el 31 dic» si la promoción vence. */
export function textoVigencia(o: OfertaPublica): string | null {
  if (!o.vigenteHasta) return null;
  return `Hasta el ${new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "short" }).format(new Date(o.vigenteHasta))}`;
}
