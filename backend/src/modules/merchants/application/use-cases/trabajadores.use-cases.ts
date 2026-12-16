import { Rol, esAdministrador, type Actor } from '../../../../shared/domain/actor.js';
import { esUuid } from '../../../../shared/application/paginacion.js';
import { ErrorDeValidacion, ErrorProhibido } from '../../../../shared/domain/errors.js';
import { AsignacionNoEncontradaError, PuestoNoEncontradoError, UsuarioNoEncontradoParaComercianteError, UsuarioNoEsTrabajadorError } from '../../domain/errors.js';
import type { AsignacionTrabajadorRepository, ComercianteRepository, PuestoRepository, UsuarioConsultaPort } from '../ports/ports.js';

export interface AsignacionVista {
  puestoId: string;
  usuarioId: string;
  asignadoPorId: string;
  creadoEn: Date;
}

const exigirUuid = (valor: unknown, mensaje: string): string => {
  if (!esUuid(valor)) throw new ErrorDeValidacion(mensaje);
  return valor;
};

/**
 * Trabajadores de puesto (RF46, actores §5). Solo el ADMINISTRADOR asigna o retira: elegir «Quiero vender» o tener el
 * rol no concede acceso a ningún puesto; hace falta una asignación explícita registrada con el administrador que la hizo.
 */
export class AsignarTrabajador {
  constructor(
    private readonly asignaciones: AsignacionTrabajadorRepository,
    private readonly puestos: PuestoRepository,
    private readonly usuarios: UsuarioConsultaPort,
  ) {}

  async ejecutar(puestoId: unknown, usuarioId: unknown, actor: Actor): Promise<AsignacionVista> {
    if (!esAdministrador(actor)) throw new ErrorProhibido('Solo un administrador puede asignar trabajadores a un puesto.');
    const idPuesto = exigirUuid(puestoId, 'El puesto no es válido.');
    const idUsuario = exigirUuid(usuarioId, 'El usuario no es válido.');
    if (!(await this.puestos.buscarPorId(idPuesto))) throw new PuestoNoEncontradoError();
    const usuario = await this.usuarios.obtenerResumen(idUsuario);
    if (!usuario) throw new UsuarioNoEncontradoParaComercianteError();
    if (usuario.rol !== Rol.TRABAJADOR_PUESTO || !usuario.activo) throw new UsuarioNoEsTrabajadorError();
    return this.asignaciones.asignar({ puestoId: idPuesto, usuarioId: idUsuario, asignadoPorId: actor.id });
  }
}

export class RetirarTrabajador {
  constructor(private readonly asignaciones: AsignacionTrabajadorRepository) {}

  async ejecutar(puestoId: unknown, usuarioId: unknown, actor: Actor): Promise<void> {
    if (!esAdministrador(actor)) throw new ErrorProhibido('Solo un administrador puede retirar trabajadores de un puesto.');
    const idPuesto = exigirUuid(puestoId, 'El puesto no es válido.');
    const idUsuario = exigirUuid(usuarioId, 'El usuario no es válido.');
    if (!(await this.asignaciones.retirar(idPuesto, idUsuario))) throw new AsignacionNoEncontradaError();
  }
}

/** Administrador: cualquier puesto. Comerciante: solo los trabajadores de SUS puestos. Otros roles: 403. */
export class ListarTrabajadoresDePuesto {
  constructor(
    private readonly asignaciones: AsignacionTrabajadorRepository,
    private readonly puestos: PuestoRepository,
    private readonly comerciantes: ComercianteRepository,
  ) {}

  async ejecutar(puestoId: unknown, actor: Actor): Promise<AsignacionVista[]> {
    if (!esAdministrador(actor) && actor.rol !== Rol.COMERCIANTE) throw new ErrorProhibido('No tiene permiso para consultar los trabajadores del puesto.');
    const idPuesto = exigirUuid(puestoId, 'El puesto no es válido.');
    const puesto = await this.puestos.buscarPorId(idPuesto);
    if (!esAdministrador(actor)) {
      const propio = await this.comerciantes.buscarPorUsuarioId(actor.id);
      // Sin revelar si el puesto existe a quien no es su titular.
      if (!puesto || !propio || puesto.comercianteId !== propio.id) throw new ErrorProhibido('No tiene permiso para consultar los trabajadores del puesto.');
    }
    if (!puesto) throw new PuestoNoEncontradoError();
    return (await this.asignaciones.listarPorPuesto(idPuesto)).map((a) => ({ puestoId: idPuesto, ...a }));
  }
}

/** API pública interna: ids de los puestos asignados a un trabajador (vacío si no tiene ninguno). */
export class ListarIdsPuestosDeTrabajador {
  constructor(private readonly asignaciones: AsignacionTrabajadorRepository) {}

  ejecutar(usuarioId: string): Promise<string[]> {
    return this.asignaciones.idsPuestosDeTrabajador(usuarioId);
  }
}
