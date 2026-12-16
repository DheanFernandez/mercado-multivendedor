import { Inject, Injectable } from '@nestjs/common';
import { Precio } from '../../../shared/domain/precio.js';
import { ObtenerPromocionesVigentes, porcentajeAhorro } from '../../promotions/index.js';
import type { OfertaPublica, OfertasPort } from '../application/ports/catalogo.repository.js';

/** Adaptador del puerto de ofertas: usa la API pública de Promociones. Una oferta que no rebaja el precio actual no se publica. */
@Injectable()
export class OfertasPromocionesAdapter implements OfertasPort {
  constructor(@Inject(ObtenerPromocionesVigentes) private readonly vigentes: ObtenerPromocionesVigentes) {}

  async vigentesDe(productos: readonly { id: string; precioCentimos: number }[]): Promise<Map<string, OfertaPublica>> {
    const precio = new Map(productos.map((p) => [p.id, p.precioCentimos]));
    const mapa = new Map<string, OfertaPublica>();
    for (const p of await this.vigentes.ejecutar(productos.map((x) => x.id))) {
      const lista = precio.get(p.productoId);
      if (lista === undefined) continue;
      if (p.tipo === 'PRECIO_OFERTA') {
        if (p.precioOfertaCentimos === null || p.precioOfertaCentimos >= lista) continue;
        mapa.set(p.productoId, { tipo: p.tipo, precioOferta: Precio.desdeCentimos(p.precioOfertaCentimos).toString(), porcentajeAhorro: porcentajeAhorro(lista, p.precioOfertaCentimos), vigenteHasta: p.vigenteHasta });
      } else if (p.beneficio) {
        mapa.set(p.productoId, {
          tipo: p.tipo,
          compraMinima: p.compraMinima ?? undefined,
          cantidadRegalo: p.cantidadRegalo ?? undefined,
          porcentajeDescuento: p.porcentajeDescuento ?? undefined,
          beneficio: { productoId: p.beneficio.productoId, nombre: p.beneficio.nombre, unidadVenta: p.beneficio.unidadVenta },
          vigenteHasta: p.vigenteHasta,
        });
      }
    }
    return mapa;
  }
}
