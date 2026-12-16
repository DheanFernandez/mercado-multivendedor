import { Inject, Injectable } from '@nestjs/common';
import { ListarIdsPuestosDeTitular, ObtenerPuestoParaProductos } from '../../merchants/index.js';
import { ObtenerPuestoDeProducto } from '../../products/index.js';
import type { ProductoPromocionPort } from '../application/ports/ports.js';

/** Adaptador hacia las APIs públicas de Productos y Comerciantes y puestos. */
@Injectable()
export class ProductoPromocionAdapter implements ProductoPromocionPort {
  constructor(
    @Inject(ObtenerPuestoDeProducto) private readonly puestoDeProducto: ObtenerPuestoDeProducto,
    @Inject(ObtenerPuestoParaProductos) private readonly obtenerPuesto: ObtenerPuestoParaProductos,
    @Inject(ListarIdsPuestosDeTitular) private readonly listarIds: ListarIdsPuestosDeTitular,
  ) {}

  async producto(productoId: string) {
    const p = await this.puestoDeProducto.ejecutar(productoId);
    if (!p) return null;
    const puesto = await this.obtenerPuesto.ejecutar(p.puestoId);
    return puesto ? { productoId: p.productoId, puestoId: puesto.id, unidadVenta: p.unidadVenta, nombre: p.nombre, precioCentimos: p.precioCentimos, usuarioIdTitular: puesto.usuarioIdTitular } : null;
  }

  idsPuestoDeTitular(usuarioId: string) {
    return this.listarIds.ejecutar(usuarioId);
  }
}
