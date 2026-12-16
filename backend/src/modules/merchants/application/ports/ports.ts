import type { Rol } from '../../../../shared/domain/actor.js';
import type { Comerciante } from '../../domain/comerciante.entity.js';
import type { Puesto } from '../../domain/puesto.entity.js';

export interface ComercianteRepository {
  /** Crea o actualiza (nombre y estado). @throws ComercianteYaRegistradoError */
  guardar(comerciante: Comerciante): Promise<void>;
  buscarPorId(id: string): Promise<Comerciante | null>;
  buscarPorUsuarioId(usuarioId: string): Promise<Comerciante | null>;
  listar(opciones: { limite: number; desplazamiento: number }): Promise<Comerciante[]>;
}

export interface PuestoRepository {
  /** Crea o actualiza (código, nombre, comerciante y estado). @throws CodigoPuestoDuplicadoError */
  guardar(puesto: Puesto): Promise<void>;
  buscarPorId(id: string): Promise<Puesto | null>;
  /** Puestos activos cuyo comerciante también está activo (visibles para el público). */
  listarOperativos(opciones: { limite: number; desplazamiento: number }): Promise<Puesto[]>;
  listar(opciones: { comercianteId?: string; limite: number; desplazamiento: number }): Promise<Puesto[]>;
}

/** Asignaciones de usuarios TRABAJADOR_PUESTO a puestos (tabla puesto_trabajadores). */
export interface AsignacionTrabajadorRepository {
  /** Idempotente: asignar dos veces el mismo usuario al mismo puesto no duplica ni falla. */
  asignar(c: { puestoId: string; usuarioId: string; asignadoPorId: string }): Promise<{ puestoId: string; usuarioId: string; asignadoPorId: string; creadoEn: Date }>;
  /** Devuelve false si la asignación no existía. */
  retirar(puestoId: string, usuarioId: string): Promise<boolean>;
  listarPorPuesto(puestoId: string): Promise<{ usuarioId: string; asignadoPorId: string; creadoEn: Date }[]>;
  idsPuestosDeTrabajador(usuarioId: string): Promise<string[]>;
}

/** Puerto hacia el módulo de usuarios (el adaptador usa su API pública). */
export interface UsuarioConsultaPort {
  obtenerResumen(id: string): Promise<{ id: string; rol: Rol; activo: boolean } | null>;
}

export const COMERCIANTE_REPOSITORY = Symbol('COMERCIANTE_REPOSITORY');
export const PUESTO_REPOSITORY = Symbol('PUESTO_REPOSITORY');
export const ASIGNACION_TRABAJADOR_REPOSITORY = Symbol('ASIGNACION_TRABAJADOR_REPOSITORY');
export const USUARIO_CONSULTA_PORT = Symbol('USUARIO_CONSULTA_PORT');
