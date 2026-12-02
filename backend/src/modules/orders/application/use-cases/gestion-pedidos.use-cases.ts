import { Rol, esAdministrador, type Actor } from '../../../../shared/domain/actor.js';
import { esUuid, paginar, type Pagina } from '../../../../shared/application/paginacion.js';
import { ErrorDeValidacion, ErrorProhibido } from '../../../../shared/domain/errors.js';
import { PagoEnLineaEnCursoError, PedidoNoCancelableError, PedidoNoEncontradoError, SubpedidoNoEncontradoError } from '../../domain/errors.js';
import { EstadoSubpedido, esEstadoSubpedido, puedeTransicionar } from '../../domain/estado-subpedido.js';
import type { Pedido } from '../../domain/pedido.entity.js';
import type { Subpedido } from '../../domain/subpedido.entity.js';
import type { CierreReservaPort, GestionSubpedidosRepository, PuestosPedidosPort, SubpedidoConPedido } from '../ports/gestion.ports.js';
import { SIN_PAGOS_EN_LINEA, type PagoEnLineaPort } from '../ports/pago-en-linea.port.js';
import type { PedidoRepository, ResumenPedido } from '../ports/pedido.repository.js';
import type { RelojPort } from '../ports/reloj.port.js';
import type { UnidadDeTrabajo } from '../ports/unidad-de-trabajo.port.js';
import { claveReservaSubpedido } from './crear-pedido.use-case.js';

const E = EstadoSubpedido;
/** Estados en los que el pedido sigue vivo (la reserva de stock está vigente). */
export const ESTADOS_ACTIVOS: readonly EstadoSubpedido[] = [E.ESPERANDO_PAGO, E.PAGO_APROBADO, E.EN_PREPARACION, E.LISTO_PARA_RETIRO];

export const ORIGEN = { CLIENTE: 'CLIENTE', PUESTO: 'PUESTO', EXPIRACION: 'EXPIRACION' } as const;

function exigirCliente(actor: Actor): string {
  if (actor.rol !== Rol.CLIENTE) throw new ErrorProhibido('Solo los clientes tienen pedidos.');
  return actor.id;
}

/** Último cambio registrado por `transicionar` (es el que hay que persistir). */
const ultimo = (s: Subpedido) => s.historial[s.historial.length - 1]!;

/** Cierra la reserva del subpedido según el estado alcanzado. Misma transacción que el cambio de estado. */
async function cerrarReserva(reservas: CierreReservaPort, s: Subpedido, motivo: string): Promise<void> {
  const clave = claveReservaSubpedido(s.id);
  if (s.estado === E.ENTREGADO) await reservas.confirmarVenta(clave);
  else if (s.estado === E.CANCELADO || s.estado === E.EXPIRADO) await reservas.liberar(clave, motivo);
}

// ───────────── Cliente ─────────────

/** RF30. Detalle de un pedido propio (otro cliente o inexistente ⇒ 404). */
export class ConsultarPedido {
  constructor(private readonly pedidos: PedidoRepository) {}

  async ejecutar(actor: Actor, id: unknown): Promise<Pedido> {
    const clienteId = exigirCliente(actor);
    if (!esUuid(id)) throw new PedidoNoEncontradoError();
    const pedido = await this.pedidos.buscarPorId(clienteId, id);
    if (!pedido) throw new PedidoNoEncontradoError();
    return pedido;
  }
}

/** RF30. Historial del cliente, del más reciente al más antiguo. */
export class ListarPedidos {
  constructor(private readonly pedidos: PedidoRepository) {}

  async ejecutar(actor: Actor, f: { pagina?: number; limite?: number } = {}): Promise<Pagina<ResumenPedido>> {
    const clienteId = exigirCliente(actor);
    const { pagina, limite, desplazamiento } = paginar(f.pagina, f.limite, 50);
    const { items, total } = await this.pedidos.listar(clienteId, { limite, desplazamiento });
    return { datos: items, pagina, limite, total, totalPaginas: Math.ceil(total / limite) };
  }
}

/**
 * El cliente cancela lo que ningún puesto ha empezado a preparar: cada subpedido en ESPERANDO_PAGO pasa a CANCELADO y
 * libera su reserva. Los que ya están en preparación siguen su curso. Todo en UNA unidad de trabajo.
 */
export class CancelarPedido {
  constructor(
    private readonly uow: UnidadDeTrabajo,
    private readonly pedidos: PedidoRepository,
    private readonly gestion: GestionSubpedidosRepository,
    private readonly reservas: CierreReservaPort,
    private readonly reloj: RelojPort,
  ) {}

  async ejecutar(actor: Actor, id: unknown): Promise<Pedido> {
    const clienteId = exigirCliente(actor);
    if (!esUuid(id)) throw new PedidoNoEncontradoError();
    return this.uow.ejecutar(async () => {
      const pedido = await this.pedidos.buscarPorId(clienteId, id);
      if (!pedido) throw new PedidoNoEncontradoError();
      let canceladas = 0;
      for (const { id: subId } of [...pedido.subpedidos].sort((a, b) => (a.id < b.id ? -1 : 1))) {
        const actual = await this.gestion.bloquear(subId); // estado vigente bajo bloqueo (un puesto pudo avanzarlo)
        if (!actual || actual.subpedido.estado !== E.ESPERANDO_PAGO) continue;
        const nuevo = actual.subpedido.transicionar(E.CANCELADO, { origen: ORIGEN.CLIENTE, actorId: clienteId, creadoEn: this.reloj.ahora() });
        await this.gestion.guardarEstado(subId, nuevo.estado, ultimo(nuevo));
        await cerrarReserva(this.reservas, nuevo, 'CANCELACION_CLIENTE');
        canceladas++;
      }
      if (canceladas === 0) throw new PedidoNoCancelableError();
      return (await this.pedidos.buscarPorId(clienteId, id))!;
    });
  }
}

// ───────────── Puestos ─────────────

/** Puestos que el actor gestiona: titular ⇒ los suyos; trabajador ⇒ los asignados; administrador ⇒ todos (lectura). */
async function puestosGestionables(actor: Actor, puestos: PuestosPedidosPort): Promise<string[] | 'todos'> {
  if (esAdministrador(actor)) return 'todos';
  if (actor.rol === Rol.COMERCIANTE) return puestos.idsDeTitular(actor.id);
  if (actor.rol === Rol.TRABAJADOR_PUESTO) return puestos.idsDeTrabajador(actor.id);
  throw new ErrorProhibido('No tiene permiso para gestionar pedidos de puestos.');
}

/** Pedidos recibidos por los puestos del actor. Cada elemento trae SOLO el subpedido de su puesto. */
export class ListarSubpedidosGestion {
  constructor(private readonly gestion: GestionSubpedidosRepository, private readonly puestos: PuestosPedidosPort) {}

  async ejecutar(actor: Actor, f: { estado?: unknown; puestoId?: unknown; pagina?: number; limite?: number } = {}): Promise<Pagina<SubpedidoConPedido>> {
    const { pagina, limite, desplazamiento } = paginar(f.pagina, f.limite, 50);
    if (f.estado !== undefined && f.estado !== 'ACTIVOS' && !esEstadoSubpedido(f.estado)) throw new ErrorDeValidacion('El estado no es válido.');
    if (f.puestoId !== undefined && !esUuid(f.puestoId)) throw new ErrorDeValidacion('El puesto no es válido.');
    const permitidos = await puestosGestionables(actor, this.puestos);
    let puestoIds = permitidos === 'todos' ? undefined : permitidos;
    if (f.puestoId) {
      if (puestoIds && !puestoIds.includes(f.puestoId)) throw new ErrorProhibido('No puede consultar pedidos de un puesto que no gestiona.');
      puestoIds = [f.puestoId];
    }
    const vacio = { datos: [], pagina, limite, total: 0, totalPaginas: 0 };
    if (puestoIds && puestoIds.length === 0) return vacio;
    const estados = f.estado === undefined ? undefined : f.estado === 'ACTIVOS' ? [...ESTADOS_ACTIVOS] : [f.estado as EstadoSubpedido];
    // «Por atender» es una cola: primero lo que espera desde antes. El resto de listas, lo más reciente primero.
    const orden = f.estado === 'ACTIVOS' ? 'antiguos' : 'recientes';
    const { items, total } = await this.gestion.listar({ puestoIds, estados, orden, limite, desplazamiento });
    return { datos: items, pagina, limite, total, totalPaginas: Math.ceil(total / limite) };
  }
}

/** Estados que puede fijar a mano cada rol del puesto (PAGO_APROBADO y EXPIRADO nunca se fijan a mano). */
const DESTINOS_TITULAR: readonly EstadoSubpedido[] = [E.EN_PREPARACION, E.LISTO_PARA_RETIRO, E.ENTREGADO, E.CANCELADO];
const DESTINOS_TRABAJADOR: readonly EstadoSubpedido[] = [E.EN_PREPARACION, E.LISTO_PARA_RETIRO, E.ENTREGADO];

/**
 * El puesto avanza su parte del pedido. ENTREGADO = entregado y cobrado en el puesto (pago presencial): confirma la venta
 * de lo reservado. CANCELADO libera la reserva. Estado, historial y stock cambian en UNA unidad de trabajo, con la fila
 * del subpedido bloqueada (dos cambios simultáneos se serializan; el segundo ve el estado nuevo).
 */
export class CambiarEstadoSubpedido {
  constructor(
    private readonly uow: UnidadDeTrabajo,
    private readonly gestion: GestionSubpedidosRepository,
    private readonly puestos: PuestosPedidosPort,
    private readonly reservas: CierreReservaPort,
    private readonly reloj: RelojPort,
    private readonly pagos: PagoEnLineaPort = SIN_PAGOS_EN_LINEA,
  ) {}

  async ejecutar(actor: Actor, subpedidoId: unknown, estado: unknown): Promise<SubpedidoConPedido> {
    if (actor.rol !== Rol.COMERCIANTE && actor.rol !== Rol.TRABAJADOR_PUESTO) {
      throw new ErrorProhibido('Solo el comerciante titular o su personal gestionan los pedidos del puesto.');
    }
    if (!esUuid(subpedidoId)) throw new SubpedidoNoEncontradoError();
    if (!esEstadoSubpedido(estado)) throw new ErrorDeValidacion('El estado no es válido.');
    // Autorización por propiedad ANTES de la unidad (y antes de validar la transición: a quien no es del puesto no se le
    // revela su estado). El puesto de un subpedido no cambia nunca (trigger), así que no hay carrera con el bloqueo.
    const puestoId = await this.gestion.puestoDe(subpedidoId);
    if (!puestoId) throw new SubpedidoNoEncontradoError();
    const personal = await this.puestos.personal(puestoId);
    const esTitular = actor.rol === Rol.COMERCIANTE && personal?.usuarioIdTitular === actor.id;
    const esTrabajador = actor.rol === Rol.TRABAJADOR_PUESTO && (personal?.usuarioIdsTrabajadores ?? []).includes(actor.id);
    if (!esTitular && !esTrabajador) throw new ErrorProhibido('El pedido pertenece a otro puesto.');
    const destinos = esTitular ? DESTINOS_TITULAR : DESTINOS_TRABAJADOR;
    if (!destinos.includes(estado)) {
      throw new ErrorProhibido(estado === E.CANCELADO ? 'Solo el comerciante titular puede cancelar un pedido.' : 'Ese estado no se fija a mano.');
    }
    return this.uow.ejecutar(async () => {
      const actual = await this.gestion.bloquear(subpedidoId);
      if (!actual) throw new SubpedidoNoEncontradoError();
      // ADR-005 §5.4: con un pago en línea en curso, el puesto espera la confirmación de la pasarela antes de preparar.
      if (estado === E.EN_PREPARACION && actual.subpedido.estado === E.ESPERANDO_PAGO && (await this.pagos.hayPagoEnCurso(actual.pedido.id))) {
        throw new PagoEnLineaEnCursoError();
      }
      const nuevo = actual.subpedido.transicionar(estado, { origen: ORIGEN.PUESTO, actorId: actor.id, creadoEn: this.reloj.ahora() });
      await this.gestion.guardarEstado(nuevo.id, nuevo.estado, ultimo(nuevo));
      await cerrarReserva(this.reservas, nuevo, 'CANCELACION_PUESTO');
      return { pedido: actual.pedido, subpedido: nuevo };
    });
  }
}

/**
 * Pedidos no recogidos a tiempo: cada subpedido activo cuyo plazo venció pasa a EXPIRADO y libera su reserva, en su
 * propia unidad de trabajo (un fallo no afecta a los demás). Lo invoca un proceso periódico.
 */
export class ExpirarPedidosVencidos {
  constructor(
    private readonly uow: UnidadDeTrabajo,
    private readonly gestion: GestionSubpedidosRepository,
    private readonly reservas: CierreReservaPort,
    private readonly reloj: RelojPort,
  ) {}

  async ejecutar(lote = 100): Promise<{ expirados: number }> {
    const ahora = this.reloj.ahora();
    let expirados = 0;
    for (const id of await this.gestion.vencidos(ahora, lote)) {
      const hecho = await this.uow.ejecutar(async () => {
        const actual = await this.gestion.bloquear(id);
        if (!actual || !puedeTransicionar(actual.subpedido.estado, E.EXPIRADO) || actual.pedido.reservaVenceEn > ahora) return false;
        const nuevo = actual.subpedido.transicionar(E.EXPIRADO, { origen: ORIGEN.EXPIRACION, actorId: null, creadoEn: ahora });
        await this.gestion.guardarEstado(id, nuevo.estado, ultimo(nuevo));
        await cerrarReserva(this.reservas, nuevo, 'EXPIRACION_PEDIDO');
        return true;
      });
      if (hecho) expirados++;
    }
    return { expirados };
  }
}
