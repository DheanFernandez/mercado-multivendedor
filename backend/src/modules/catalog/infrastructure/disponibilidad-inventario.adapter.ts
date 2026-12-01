import { Inject, Injectable } from '@nestjs/common';
import { ConsultarDisponibilidades } from '../../inventory/index.js';
import type { DisponibilidadPort } from '../application/ports/catalogo.repository.js';

/** Adaptador del puerto de disponibilidad: usa la API pública de Inventario (spec 004, E6-B). */
@Injectable()
export class DisponibilidadInventarioAdapter implements DisponibilidadPort {
  constructor(@Inject(ConsultarDisponibilidades) private readonly consultar: ConsultarDisponibilidades) {}

  disponibles(productoIds: readonly string[]): Promise<Map<string, number>> {
    return this.consultar.ejecutar(productoIds);
  }
}
