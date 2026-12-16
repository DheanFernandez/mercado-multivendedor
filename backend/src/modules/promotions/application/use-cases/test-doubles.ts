/** Dobles de prueba en memoria (solo para pruebas) del módulo Promociones. */
import { randomUUID } from 'node:crypto';
import type { PromocionVigente } from '../../domain/aplicar-promociones.js';
import type { PromocionValidada, ProductoDePromocion } from '../../domain/promocion.js';
import type { ProductoPromocionPort, PromocionGuardada, PromocionRepository } from '../ports/ports.js';

export interface InfoProducto {
  nombre: string;
  unidadVenta: string;
  presentacion?: string | null;
  precioCentimos: number;
}

interface Fila {
  id: string;
  productoId: string;
  puestoId: string;
  datos: PromocionValidada;
  activa: boolean;
  actualizadoEn: Date;
}

export class PromocionesEnMemoria implements PromocionRepository {
  readonly filas = new Map<string, Fila>();
  constructor(private readonly info: (productoId: string) => InfoProducto | undefined = () => undefined) {}

  async guardar(c: { productoId: string; puestoId: string; datos: PromocionValidada }) {
    const previa = this.filas.get(c.productoId);
    this.filas.set(c.productoId, { id: previa?.id ?? randomUUID(), productoId: c.productoId, puestoId: c.puestoId, datos: c.datos, activa: true, actualizadoEn: new Date() });
  }
  async quitar(productoId: string) { return this.filas.delete(productoId); }

  private vista(f: Fila): PromocionGuardada {
    const b = f.datos.productoBeneficioId ? this.info(f.datos.productoBeneficioId) : undefined;
    return {
      id: f.id,
      productoId: f.productoId,
      productoNombre: this.info(f.productoId)?.nombre ?? '',
      puestoId: f.puestoId,
      tipo: f.datos.tipo,
      precioOfertaCentimos: f.datos.precioOfertaCentimos,
      compraMinima: f.datos.compraMinima,
      productoBeneficio: f.datos.productoBeneficioId ? { id: f.datos.productoBeneficioId, nombre: b?.nombre ?? '', unidadVenta: b?.unidadVenta ?? 'UNIDAD' } : null,
      cantidadRegalo: f.datos.cantidadRegalo,
      porcentajeDescuento: f.datos.porcentajeDescuento,
      activa: f.activa,
      vigenteHasta: f.datos.vigenteHasta,
      actualizadoEn: f.actualizadoEn,
    };
  }
  async obtener(productoId: string) { const f = this.filas.get(productoId); return f ? this.vista(f) : null; }
  async listarDePuestos(puestoIds: readonly string[] | null) { return [...this.filas.values()].filter((f) => puestoIds === null || puestoIds.includes(f.puestoId)).map((f) => this.vista(f)); }
  async vigentes(productoIds: readonly string[], ahora: Date): Promise<PromocionVigente[]> {
    const salida: PromocionVigente[] = [];
    for (const f of this.filas.values()) {
      if (!productoIds.includes(f.productoId) || !f.activa || (f.datos.vigenteHasta !== null && f.datos.vigenteHasta <= ahora)) continue;
      const b = f.datos.productoBeneficioId ? this.info(f.datos.productoBeneficioId) : undefined;
      if (f.datos.tipo !== 'PRECIO_OFERTA' && !b) continue;
      salida.push({
        id: f.id,
        productoId: f.productoId,
        productoNombre: this.info(f.productoId)?.nombre ?? '',
        puestoId: f.puestoId,
        tipo: f.datos.tipo,
        precioOfertaCentimos: f.datos.precioOfertaCentimos,
        compraMinima: f.datos.compraMinima,
        beneficio: b && f.datos.productoBeneficioId ? { productoId: f.datos.productoBeneficioId, nombre: b.nombre, unidadVenta: b.unidadVenta, presentacion: b.presentacion ?? null, precioCentimos: b.precioCentimos } : null,
        cantidadRegalo: f.datos.cantidadRegalo,
        porcentajeDescuento: f.datos.porcentajeDescuento,
        vigenteHasta: f.datos.vigenteHasta,
      });
    }
    return salida;
  }
}

export class ProductosPromocionEnMemoria implements ProductoPromocionPort {
  readonly productos = new Map<string, ProductoDePromocion & { usuarioIdTitular: string }>();
  async producto(productoId: string) { return this.productos.get(productoId) ?? null; }
  async idsPuestoDeTitular(usuarioId: string) { return [...new Set([...this.productos.values()].filter((p) => p.usuarioIdTitular === usuarioId).map((p) => p.puestoId))]; }
}
