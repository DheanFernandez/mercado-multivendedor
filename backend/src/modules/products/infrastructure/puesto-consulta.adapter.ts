import { Inject, Injectable } from '@nestjs/common';
import { ListarIdsPuestosDeTitular, ListarIdsPuestosDeTrabajador, ObtenerPuestoParaProductos } from '../../merchants/index.js';
import type { PuestoConsultaPort } from '../application/ports/ports.js';

/** Adaptador hacia la API pública del módulo Comerciantes y puestos. */
@Injectable()
export class PuestoConsultaAdapter implements PuestoConsultaPort {
  constructor(
    @Inject(ObtenerPuestoParaProductos) private readonly obtenerPuesto: ObtenerPuestoParaProductos,
    @Inject(ListarIdsPuestosDeTitular) private readonly listarIds: ListarIdsPuestosDeTitular,
    @Inject(ListarIdsPuestosDeTrabajador) private readonly listarAsignados: ListarIdsPuestosDeTrabajador,
  ) {}

  obtener(puestoId: string) {
    return this.obtenerPuesto.ejecutar(puestoId);
  }

  idsDeTitular(usuarioId: string) {
    return this.listarIds.ejecutar(usuarioId);
  }

  idsDeTrabajador(usuarioId: string) {
    return this.listarAsignados.ejecutar(usuarioId);
  }
}
