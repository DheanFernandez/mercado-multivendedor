import { Inject, Injectable } from '@nestjs/common';
import { ListarIdsPuestosDeTitular, ListarIdsPuestosDeTrabajador, ObtenerPuestoParaProductos } from '../../merchants/index.js';
import { ObtenerPuestoDeProducto } from '../../products/index.js';
import type { PropiedadProductoPort } from '../application/ports/ports.js';

/** Adaptador hacia las APIs públicas de Productos y Comerciantes y puestos. */
@Injectable()
export class PropiedadProductoAdapter implements PropiedadProductoPort {
  constructor(
    @Inject(ObtenerPuestoDeProducto) private readonly puestoDeProducto: ObtenerPuestoDeProducto,
    @Inject(ObtenerPuestoParaProductos) private readonly obtenerPuesto: ObtenerPuestoParaProductos,
    @Inject(ListarIdsPuestosDeTitular) private readonly listarIds: ListarIdsPuestosDeTitular,
    @Inject(ListarIdsPuestosDeTrabajador) private readonly listarAsignados: ListarIdsPuestosDeTrabajador,
  ) {}

  async productoConTitular(productoId: string) {
    const producto = await this.puestoDeProducto.ejecutar(productoId);
    if (!producto) return null;
    const puesto = await this.obtenerPuesto.ejecutar(producto.puestoId);
    return puesto
      ? { productoId: producto.productoId, puestoId: puesto.id, unidadVenta: producto.unidadVenta, usuarioIdTitular: puesto.usuarioIdTitular, usuarioIdsTrabajadores: puesto.usuarioIdsTrabajadores }
      : null;
  }

  idsPuestoDeTitular(usuarioId: string) {
    return this.listarIds.ejecutar(usuarioId);
  }

  idsPuestoDeTrabajador(usuarioId: string) {
    return this.listarAsignados.ejecutar(usuarioId);
  }
}
