import type { AsignacionTrabajadorRepository } from '../ports/ports.js';

/** Asignaciones de trabajadores en memoria (pruebas unitarias y e2e; sin base de datos). */
export class AsignacionesEnMemoria implements AsignacionTrabajadorRepository {
  filas: { puestoId: string; usuarioId: string; asignadoPorId: string; creadoEn: Date }[] = [];

  async asignar(c: { puestoId: string; usuarioId: string; asignadoPorId: string }) {
    const existente = this.filas.find((f) => f.puestoId === c.puestoId && f.usuarioId === c.usuarioId);
    if (existente) return existente;
    const fila = { ...c, creadoEn: new Date() };
    this.filas.push(fila);
    return fila;
  }

  async retirar(puestoId: string, usuarioId: string) {
    const antes = this.filas.length;
    this.filas = this.filas.filter((f) => !(f.puestoId === puestoId && f.usuarioId === usuarioId));
    return this.filas.length < antes;
  }

  async listarPorPuesto(puestoId: string) {
    return this.filas.filter((f) => f.puestoId === puestoId).map(({ usuarioId, asignadoPorId, creadoEn }) => ({ usuarioId, asignadoPorId, creadoEn }));
  }

  async idsPuestosDeTrabajador(usuarioId: string) {
    return this.filas.filter((f) => f.usuarioId === usuarioId).map((f) => f.puestoId);
  }
}
