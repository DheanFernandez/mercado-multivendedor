import { ESCALA, aMilis, deMilis, esFraccionable } from '../../../shared/domain/cantidad.js';

/**
 * Cálculo PURO de las promociones de un carrito (la misma función sirve al carrito que se muestra y al pedido que se crea, así el
 * cliente paga exactamente lo que vio). Importes en céntimos enteros; cantidades en milésimas exactas. Sin dependencias.
 */
export type TipoPromocion = 'PRECIO_OFERTA' | 'REGALO' | 'DESCUENTO_OTRO';

export interface ProductoBeneficio {
  productoId: string;
  nombre: string;
  unidadVenta: string;
  presentacion: string | null;
  precioCentimos: number;
}

/** Promoción vigente (activa y sin vencer) de un producto. */
export interface PromocionVigente {
  id: string;
  productoId: string;
  productoNombre: string;
  puestoId: string;
  tipo: TipoPromocion;
  precioOfertaCentimos: number | null;
  /** REGALO y DESCUENTO_OTRO: cantidad del producto que activa la promoción. */
  compraMinima: number | null;
  /** REGALO: producto que se regala. DESCUENTO_OTRO: producto que lleva el descuento. */
  beneficio: ProductoBeneficio | null;
  cantidadRegalo: number | null;
  porcentajeDescuento: number | null;
  vigenteHasta: Date | null;
}

export interface LineaCompra {
  productoId: string;
  puestoId: string;
  cantidad: number;
  unidadVenta: string;
  precioListaCentimos: number;
}

export interface LineaConPromocion {
  productoId: string;
  cantidad: number;
  precioUnitarioCentimos: number;
  /** Precio antes de la promoción; null si no se aplicó ninguna. */
  precioListaCentimos: number | null;
  promocion: string | null;
  promocionId: string | null;
}

export interface Regalo {
  productoId: string;
  puestoId: string;
  nombre: string;
  unidadVenta: string;
  presentacion: string | null;
  cantidad: number;
  precioListaCentimos: number;
  promocion: string;
  promocionId: string;
}

export interface ResultadoPromociones {
  lineas: LineaConPromocion[];
  regalos: Regalo[];
}

/** Descuento porcentual sobre un precio en céntimos, redondeado al céntimo (mitad hacia arriba): 850 con 20 % → 680. */
export const precioConDescuento = (precioCentimos: number, porcentaje: number): number =>
  Number((BigInt(precioCentimos) * BigInt(100 - porcentaje) + 50n) / 100n);

/** Ahorro en porcentaje entero (redondeado) de un precio de oferta respecto del de lista: 850 → 690 ≈ 19. */
export const porcentajeAhorro = (listaCentimos: number, ofertaCentimos: number): number =>
  Math.round(((listaCentimos - ofertaCentimos) * 100) / listaCentimos);

export const vigente = (p: { vigenteHasta: Date | null }, ahora: Date): boolean => p.vigenteHasta === null || p.vigenteHasta.getTime() > ahora.getTime();

/**
 * `disponibleDe(productoId)`: unidades que se pueden regalar hoy; un regalo nunca supera lo disponible (se entrega menos, no falla el
 * pedido). Si no se informa, no se limita.
 */
export function aplicarPromociones(
  lineas: readonly LineaCompra[],
  promociones: readonly PromocionVigente[],
  disponibleDe?: (productoId: string) => number,
): ResultadoPromociones {
  const cantidad = new Map(lineas.map((l) => [l.productoId, aMilis(l.cantidad)]));
  const activas = promociones.filter((p) => lineas.some((l) => l.productoId === p.productoId && l.puestoId === p.puestoId));

  const aplicadas: LineaConPromocion[] = lineas.map((l) => {
    let mejor: { precio: number; texto: string; id: string } | null = null;
    const candidato = (precio: number, texto: string, id: string) => {
      if (precio > 0 && precio < l.precioListaCentimos && (mejor === null || precio < mejor.precio)) mejor = { precio, texto, id };
    };
    for (const p of promociones) {
      if (p.puestoId !== l.puestoId) continue;
      if (p.tipo === 'PRECIO_OFERTA' && p.productoId === l.productoId && p.precioOfertaCentimos !== null) {
        candidato(p.precioOfertaCentimos, 'Oferta', p.id);
      }
      if (p.tipo === 'DESCUENTO_OTRO' && p.beneficio?.productoId === l.productoId && p.porcentajeDescuento !== null && p.compraMinima !== null) {
        if ((cantidad.get(p.productoId) ?? 0) >= aMilis(p.compraMinima)) {
          candidato(precioConDescuento(l.precioListaCentimos, p.porcentajeDescuento), `${p.porcentajeDescuento} % de descuento por tu compra de ${p.productoNombre}`, p.id);
        }
      }
    }
    const m = mejor as { precio: number; texto: string; id: string } | null;
    return m
      ? { productoId: l.productoId, cantidad: l.cantidad, precioUnitarioCentimos: m.precio, precioListaCentimos: l.precioListaCentimos, promocion: m.texto, promocionId: m.id }
      : { productoId: l.productoId, cantidad: l.cantidad, precioUnitarioCentimos: l.precioListaCentimos, precioListaCentimos: null, promocion: null, promocionId: null };
  });

  // Regalos: por cada múltiplo completo de la compra mínima, la cantidad de regalo; sin pasar de lo disponible.
  const regalos = new Map<string, Regalo>();
  for (const p of activas) {
    if (p.tipo !== 'REGALO' || !p.beneficio || p.compraMinima === null || p.cantidadRegalo === null) continue;
    const minimo = aMilis(p.compraMinima);
    const veces = Math.floor((cantidad.get(p.productoId) ?? 0) / minimo);
    if (veces < 1) continue;
    let milis = aMilis(p.cantidadRegalo) * veces;
    if (disponibleDe) {
      const libre = aMilis(disponibleDe(p.beneficio.productoId)) - (cantidad.get(p.beneficio.productoId) ?? 0);
      milis = Math.min(milis, Math.max(0, libre));
    }
    if (!esFraccionable(p.beneficio.unidadVenta)) milis = Math.floor(milis / ESCALA) * ESCALA;
    if (milis <= 0) continue;
    const previo = regalos.get(p.beneficio.productoId);
    if (previo) {
      previo.cantidad = deMilis(aMilis(previo.cantidad) + milis);
      continue;
    }
    regalos.set(p.beneficio.productoId, {
      productoId: p.beneficio.productoId,
      puestoId: p.puestoId,
      nombre: p.beneficio.nombre,
      unidadVenta: p.beneficio.unidadVenta,
      presentacion: p.beneficio.presentacion,
      cantidad: deMilis(milis),
      precioListaCentimos: p.beneficio.precioCentimos,
      promocion: `Regalo por tu compra de ${p.productoNombre}`,
      promocionId: p.id,
    });
  }
  return { lineas: aplicadas, regalos: [...regalos.values()].sort((a, b) => (a.productoId < b.productoId ? -1 : 1)) };
}
