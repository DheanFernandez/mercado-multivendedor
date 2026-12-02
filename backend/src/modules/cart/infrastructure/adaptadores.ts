import { Inject, Injectable } from '@nestjs/common';
import { ErrorNoEncontrado } from '../../../shared/domain/errors.js';
import { Precio } from '../../../shared/domain/precio.js';
import { ObtenerDetalleCatalogo, ObtenerDetallesCatalogo } from '../../catalog/index.js';
import { ConsultarDisponibilidad, ConsultarDisponibilidadesEnUnidad } from '../../inventory/index.js';
import { ObtenerPromocionesVigentes } from '../../promotions/index.js';
import type { DisponibilidadPort, ProductoVendible, ProductosVendiblesLotePort, ProductoVendiblePort, PromocionesCarritoPort } from '../application/ports/ports.js';

/** Adaptador hacia la API pública del Catálogo: solo lo publicado de puestos y categorías activos es comprable. */
@Injectable()
export class ProductoVendibleAdapter implements ProductoVendiblePort {
  constructor(@Inject(ObtenerDetalleCatalogo) private readonly detalle: ObtenerDetalleCatalogo) {}

  async obtener(productoId: string): Promise<ProductoVendible | null> {
    try {
      const p = await this.detalle.ejecutar(productoId);
      return {
        productoId: p.id,
        nombre: p.nombre,
        unidadVenta: p.unidadVenta,
        presentacion: p.presentacion,
        precioCentimos: Precio.desde(p.precio).centimos,
        puesto: p.puesto,
      };
    } catch (e) {
      if (e instanceof ErrorNoEncontrado) return null;
      throw e;
    }
  }
}

/** Adaptador en lote hacia la API pública del Catálogo (una consulta; usa la conexión de la unidad de trabajo si la hay). */
@Injectable()
export class ProductosVendiblesLoteAdapter implements ProductosVendiblesLotePort {
  constructor(@Inject(ObtenerDetallesCatalogo) private readonly detalles: ObtenerDetallesCatalogo) {}

  async obtener(productoIds: string[]): Promise<Map<string, ProductoVendible>> {
    const catalogo = await this.detalles.ejecutar(productoIds);
    return new Map(
      [...catalogo].map(([id, p]) => [id, { productoId: p.id, nombre: p.nombre, unidadVenta: p.unidadVenta, presentacion: p.presentacion, precioCentimos: Precio.desde(p.precio).centimos, puesto: p.puesto }] as const),
    );
  }
}

/** Adaptador hacia la API pública de Inventario. */
@Injectable()
export class DisponibilidadAdapter implements DisponibilidadPort {
  constructor(
    @Inject(ConsultarDisponibilidad) private readonly consultarDisponibilidad: ConsultarDisponibilidad,
    @Inject(ConsultarDisponibilidadesEnUnidad) private readonly enUnidad: ConsultarDisponibilidadesEnUnidad,
  ) {}

  disponible(productoId: string) {
    return this.consultarDisponibilidad.ejecutar(productoId);
  }

  disponiblesEnUnidad(productoIds: readonly string[]) {
    return this.enUnidad.ejecutar(productoIds);
  }
}

/** Adaptador hacia la API pública de Promociones (usa la transacción de la unidad de trabajo si la hay). */
@Injectable()
export class PromocionesCarritoAdapter implements PromocionesCarritoPort {
  constructor(@Inject(ObtenerPromocionesVigentes) private readonly consultar: ObtenerPromocionesVigentes) {}

  vigentes(productoIds: readonly string[]) {
    return this.consultar.ejecutar(productoIds);
  }
}
