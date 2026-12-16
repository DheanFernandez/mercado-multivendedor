import { Rol, esAdministrador, type Actor } from '../../../shared/domain/actor.js';
import { esUuid, paginar, type Pagina } from '../../../shared/application/paginacion.js';
import { ErrorDeConflicto, ErrorDeValidacion, ErrorNoEncontrado, ErrorProhibido, ErrorServicioNoDisponible } from '../../../shared/domain/errors.js';
import { EstadoPago, ESTADOS_EN_CURSO, estadoDesdeProveedor, puedeTransicionarPago } from '../domain/estado-pago.js';
import { PagoNoEncontradoError, PagosEnLineaNoDisponiblesError, PasarelaNoDisponibleError, PedidoNoPagableError, PedidoYaPagadoError } from '../domain/errors.js';
import { verificarFirmaMercadoPago } from '../domain/firma-webhook.js';
import type { ConfiguracionPagos } from './configuracion.js';
import {
  PagoActivoExistenteError,
  type PagoProveedor,
  type PagoRepository,
  type PasarelaPagoPort,
  type PedidoParaPago,
  type PedidosParaPagosPort,
  type RegistroPago,
  type ServiciosPagos,
} from './ports.js';

const E = EstadoPago;
export const PROVEEDOR = 'MERCADO_PAGO';
export const MONEDA = 'PEN';

function exigirCliente(actor: Actor): string {
  if (actor.rol !== Rol.CLIENTE) throw new ErrorProhibido('Solo los clientes pagan pedidos.');
  return actor.id;
}

/** Estado público de los pagos en línea (lo usa el checkout para ofrecer o no la opción). Nunca expone credenciales. */
export class ConsultarDisponibilidadPagos {
  constructor(private readonly config: ConfiguracionPagos) {}
  ejecutar() {
    return { mercadoPago: { disponible: this.config.entorno !== null, entorno: this.config.entorno } };
  }
}

// ───────────────────────── Sincronización con el estado REAL de la pasarela ─────────────────────────

export type ResultadoSincronizacion =
  | 'APROBADO'
  | 'COMPENSADO'
  | 'CAMBIO_ESTADO'
  | 'SIN_CAMBIOS'
  | 'DUPLICADO'
  | 'IMPORTE_NO_COINCIDE'
  | 'ESTADO_DESCONOCIDO'
  | 'TRANSICION_IGNORADA'
  | 'AJENO';

/**
 * Aplica el estado de UN pago de la pasarela al intento cuyo id es su referencia externa. Lo usan el webhook (tras verificar
 * la firma), la conciliación periódica y la verificación que pide el cliente al volver del checkout. Nunca confía en lo que
 * dice una notificación o la URL de retorno: recibe lo que devolvió la API (`GET /v1/payments/{id}`).
 *
 * Reglas (ADR-005 §5.3 y §10):
 * - Importe o moneda distintos ⇒ no se aprueba nada; si estaba aprobado, se devuelve (reembolso total de ese pago).
 * - Otro pago aprobado para un intento ya aprobado ⇒ duplicado: se devuelve.
 * - Aprobado con el pedido aún pagable ⇒ el pago pasa a APROBADO y TODOS los subpedidos a PAGO_APROBADO, en la misma
 *   transacción. Aprobado con la reserva vencida o el pedido cancelado ⇒ compensación: se anulan los subpedidos que
 *   seguían esperando y se devuelve el dinero. Nunca se entrega un pedido cuya reserva se liberó.
 * - Idempotente: aplicar dos veces el mismo estado no cambia nada.
 * Los reembolsos se crean en la transacción y se envían a la pasarela DESPUÉS (con clave de idempotencia).
 */
export class SincronizarPago {
  constructor(
    private readonly repo: PagoRepository,
    private readonly pedidos: PedidosParaPagosPort,
    private readonly s: ServiciosPagos,
    private readonly reembolsos: ProcesarReembolsos,
  ) {}

  async aplicar(pp: PagoProveedor, origen: string): Promise<ResultadoSincronizacion> {
    if (!pp.referencia || !esUuid(pp.referencia)) return 'AJENO';
    const resultado = await this.s.unidad(async () => {
      const pago = await this.repo.bloquear(pp.referencia!);
      if (!pago) return { r: 'AJENO' as const, pagoId: null };
      const ahora = this.s.ahora();
      const evento = (tipo: string, detalle: Record<string, unknown> = {}, estadoAnterior?: EstadoPago, estadoNuevo?: EstadoPago) =>
        this.repo.registrarEvento({ pagoId: pago.id, tipo, estadoAnterior, estadoNuevo, detalle: { origen, pagoProveedorId: pp.id, estadoProveedor: pp.estado, detalleProveedor: pp.detalle, ...detalle } }, ahora);
      // Un único reembolso TOTAL por cobro de la pasarela, sea cual sea el motivo: la clave (y X-Idempotency-Key) es el cobro.
      const reembolsoTotal = (motivo: string) =>
        this.repo.solicitarReembolso({ id: this.s.nuevoId(), pagoId: pago.id, subpedidoId: null, pagoProveedorId: pp.id, montoCentimos: pp.montoCentimos, motivo, clave: `TOTAL:${pp.id}` }, ahora);

      const nuevo = estadoDesdeProveedor(pp.estado);
      if (!nuevo) {
        await evento('ESTADO_DESCONOCIDO');
        return { r: 'ESTADO_DESCONOCIDO' as const, pagoId: pago.id };
      }

      // Conciliación de importes: el cobro debe ser exactamente el total del pedido, en soles.
      if (pp.moneda !== MONEDA || pp.montoCentimos !== pago.montoCentimos) {
        await evento('IMPORTE_NO_COINCIDE', { esperadoCentimos: pago.montoCentimos, recibidoCentimos: pp.montoCentimos, monedaRecibida: pp.moneda });
        if (nuevo === E.APROBADO && pp.montoCentimos > 0) await reembolsoTotal('IMPORTE_NO_COINCIDE');
        return { r: 'IMPORTE_NO_COINCIDE' as const, pagoId: pago.id };
      }

      // Otro cobro de la pasarela para un intento que ya aprobó uno: duplicado (se devuelve) o un intento previo (se ignora).
      if (pago.pagoProveedorId && pago.pagoProveedorId !== pp.id) {
        if (nuevo === E.APROBADO) {
          await evento('PAGO_DUPLICADO');
          await reembolsoTotal('PAGO_DUPLICADO');
          return { r: 'DUPLICADO' as const, pagoId: pago.id };
        }
        return { r: 'TRANSICION_IGNORADA' as const, pagoId: pago.id };
      }

      // Mismo estado, o la aprobación de este cobro ya se procesó (aplicada o compensada): nada que hacer.
      if (nuevo === pago.estado || (nuevo === E.APROBADO && pago.pagoProveedorId === pp.id)) {
        if (pago.estadoProveedor !== pp.estado || pago.detalleProveedor !== pp.detalle) await this.repo.actualizar(pago.id, { estadoProveedor: pp.estado, detalleProveedor: pp.detalle }, ahora);
        return { r: 'SIN_CAMBIOS' as const, pagoId: pago.id };
      }
      if (!puedeTransicionarPago(pago.estado, nuevo)) {
        await evento('TRANSICION_IGNORADA', {}, pago.estado, nuevo);
        return { r: 'TRANSICION_IGNORADA' as const, pagoId: pago.id };
      }

      if (nuevo === E.APROBADO) {
        const enCurso = pago.estado === E.PENDIENTE || pago.estado === E.EN_PROCESO || pago.estado === E.RECHAZADO;
        // Se aplica solo si no hay OTRO intento activo para el pedido (p. ej. el cliente reintentó tras un rechazo o tras
        // vencer el enlace y luego pagó el anterior): a lo sumo un cobro aplicado por pedido; el otro se devuelve.
        const otro = await this.repo.activoDelPedido(pago.pedidoId);
        const aplicable = !otro || otro.id === pago.id;
        const aprobacion = aplicable ? await this.pedidos.aprobarPago(pago.pedidoId) : ({ aprobado: false, motivo: 'OTRO_INTENTO_ACTIVO' } as const);
        if (aprobacion.aprobado) {
          await this.repo.actualizar(pago.id, { estado: E.APROBADO, pagoProveedorId: pp.id, estadoProveedor: pp.estado, detalleProveedor: pp.detalle }, ahora);
          await evento('CAMBIO_ESTADO', {}, pago.estado, E.APROBADO);
          return { r: 'APROBADO' as const, pagoId: pago.id };
        }
        // Cobro que ya no se puede aplicar (reserva vencida, pedido cancelado o ya en manos de un puesto, u otro intento
        // activo): se devuelve TODO el dinero y el intento queda cerrado (nunca APROBADO). Con la reserva vencida, además
        // se anula lo que seguía esperando: su stock ya no está garantizado. En los demás casos el pedido sigue su curso
        // normal (pago al recoger o el otro intento).
        const destino = enCurso ? E.CANCELADO : pago.estado;
        const anulados = aprobacion.motivo === 'RESERVA_VENCIDA' ? await this.pedidos.anularPorPago(pago.pedidoId) : 0;
        await this.repo.actualizar(pago.id, { estado: destino, pagoProveedorId: pp.id, estadoProveedor: pp.estado, detalleProveedor: pp.detalle }, ahora);
        await evento('COMPENSACION', { motivo: aprobacion.motivo, subpedidosAnulados: anulados }, pago.estado, destino);
        await reembolsoTotal(`COMPENSACION_${aprobacion.motivo}`);
        return { r: 'COMPENSADO' as const, pagoId: pago.id };
      }

      const cambios =
        nuevo === E.REEMBOLSADO
          ? { estado: nuevo, estadoProveedor: pp.estado, detalleProveedor: pp.detalle, montoReembolsadoCentimos: Math.min(pago.montoCentimos, Math.max(pp.montoReembolsadoCentimos, pago.montoReembolsadoCentimos)) }
          : { estado: nuevo, estadoProveedor: pp.estado, detalleProveedor: pp.detalle };
      await this.repo.actualizar(pago.id, cambios, ahora);
      await evento('CAMBIO_ESTADO', {}, pago.estado, nuevo);
      return { r: 'CAMBIO_ESTADO' as const, pagoId: pago.id };
    });
    // Fuera de la transacción: enviar los reembolsos que se acaban de solicitar (con su clave de idempotencia).
    if (resultado.pagoId && (resultado.r === 'COMPENSADO' || resultado.r === 'DUPLICADO' || resultado.r === 'IMPORTE_NO_COINCIDE')) {
      await this.reembolsos.ejecutar({ pagoId: resultado.pagoId }).catch(() => undefined); // si falla, lo reintenta la conciliación
    }
    return resultado.r;
  }
}

// ───────────────────────── Iniciar el pago (Checkout Pro) ─────────────────────────

export const vistaPago = (p: RegistroPago, ahora: Date) => ({
  id: p.id,
  pedidoId: p.pedidoId,
  estado: p.estado,
  /** PRUEBA: sin dinero real. La interfaz debe decirlo. */
  entorno: p.entorno,
  monto: (p.montoCentimos / 100).toFixed(2),
  moneda: p.moneda,
  montoReembolsado: (p.montoReembolsadoCentimos / 100).toFixed(2),
  /** Solo mientras se puede pagar. */
  urlCheckout: ESTADOS_EN_CURSO.includes(p.estado) || p.estado === E.RECHAZADO ? (p.venceEn > ahora ? p.urlCheckout : null) : null,
  venceEn: p.venceEn,
  actualizadoEn: p.actualizadoEn,
});

/**
 * El cliente elige pagar con Mercado Pago un pedido ya confirmado (reserva de stock vigente). Crea el intento (a lo sumo uno
 * activo por pedido) y la preferencia de Checkout Pro con el total exacto, un ítem por puesto y una vigencia que termina
 * ANTES de que venza la reserva. Idempotente: si ya hay un intento en curso, devuelve el mismo enlace.
 */
export class IniciarPagoEnLinea {
  constructor(
    private readonly config: ConfiguracionPagos,
    private readonly pedidos: PedidosParaPagosPort,
    private readonly repo: PagoRepository,
    private readonly pasarela: PasarelaPagoPort,
    private readonly s: ServiciosPagos,
    private readonly conciliar: ConciliarPagos,
  ) {}

  async ejecutar(actor: Actor, pedidoId: unknown): Promise<RegistroPago> {
    const clienteId = exigirCliente(actor);
    if (this.config.entorno === null) throw new PagosEnLineaNoDisponiblesError();
    if (!esUuid(pedidoId)) throw new ErrorNoEncontrado('El pedido no existe.');
    const pedido = await this.pedidos.paraCliente(clienteId, pedidoId);
    if (!pedido) throw new ErrorNoEncontrado('El pedido no existe.');
    const ahora = this.s.ahora();

    let activo = await this.repo.activoDelPedido(pedido.id);
    // Un intento cuyo enlace ya venció se consulta a la pasarela (pudo aprobarse) y se cierra antes de crear otro.
    if (activo && activo.estado !== E.APROBADO && activo.venceEn <= ahora) activo = (await this.conciliar.conciliarUno(activo.id)) ?? null;
    if (activo && activo.estado !== E.APROBADO && !ESTADOS_EN_CURSO.includes(activo.estado)) activo = null;
    if (activo?.estado === E.APROBADO) throw new PedidoYaPagadoError();
    if (activo && activo.urlCheckout && activo.venceEn > ahora) return activo;
    this.validarPagable(pedido, ahora);

    const pago = activo ?? (await this.crearIntento(pedido, ahora));
    const items = pedido.subpedidos.map((sp) => ({ id: sp.id, titulo: `Puesto ${sp.puestoCodigo} · ${sp.puestoNombre}`, montoCentimos: sp.subtotalCentimos }));
    if (items.reduce((a, i) => a + i.montoCentimos, 0) !== pago.montoCentimos) throw new ErrorDeConflicto('El total del pedido no coincide con la suma de sus puestos.');
    const retorno = `${this.config.frontendUrl}/pedidos/${pedido.id}?pago=retorno`;
    try {
      const checkout = await this.pasarela.crearCheckout({
        referencia: pago.id,
        descripcion: `Pedido ${pedido.codigo} · Mercado de Abastos`,
        items,
        venceEn: pago.venceEn,
        urlsRetorno: { exito: retorno, pendiente: retorno, fallo: retorno },
        urlNotificacion: this.config.notificacionUrl,
        claveIdempotencia: `checkout:${pago.id}`,
      });
      return await this.s.unidad(async () => {
        const t = this.s.ahora();
        const r = await this.repo.actualizar(pago.id, { preferenciaId: checkout.preferenciaId, urlCheckout: checkout.urlCheckout }, t);
        await this.repo.registrarEvento({ pagoId: pago.id, tipo: 'CHECKOUT_CREADO', detalle: { preferenciaId: checkout.preferenciaId } }, t);
        return r;
      });
    } catch (e) {
      // El cobro no llegó a crearse: el intento se cierra para que el cliente pueda reintentar (o pagar al recoger).
      await this.s.unidad(async () => {
        const t = this.s.ahora();
        await this.repo.actualizar(pago.id, { estado: E.CANCELADO, detalleProveedor: 'ERROR_AL_CREAR_CHECKOUT' }, t);
        await this.repo.registrarEvento({ pagoId: pago.id, tipo: 'ERROR_CHECKOUT', estadoAnterior: pago.estado, estadoNuevo: E.CANCELADO, detalle: { error: e instanceof Error ? e.message.slice(0, 300) : 'desconocido' } }, t);
      });
      throw e instanceof ErrorServicioNoDisponible || e instanceof ErrorDeConflicto ? e : new PasarelaNoDisponibleError('error inesperado');
    }
  }

  private validarPagable(pedido: PedidoParaPago, ahora: Date) {
    if (pedido.subpedidos.some((sp) => sp.estado !== 'ESPERANDO_PAGO')) {
      throw new PedidoNoPagableError('Este pedido ya no se puede pagar en línea: algún puesto lo empezó a preparar, lo canceló o venció.');
    }
    if (pedido.reservaVenceEn.getTime() - ahora.getTime() < this.config.margenReservaMs) {
      throw new PedidoNoPagableError('La reserva de este pedido vence pronto: no se puede iniciar un pago en línea. Puede pagar al recoger.');
    }
  }

  private async crearIntento(pedido: PedidoParaPago, ahora: Date): Promise<RegistroPago> {
    const venceEn = new Date(Math.min(pedido.reservaVenceEn.getTime() - this.config.cierreAntesDeReservaMs, ahora.getTime() + this.config.duracionCheckoutMs));
    try {
      return await this.s.unidad(async () => {
        const p = await this.repo.crear({ id: this.s.nuevoId(), pedidoId: pedido.id, entorno: 'PRUEBA', montoCentimos: pedido.totalCentimos, moneda: MONEDA, venceEn }, ahora);
        await this.repo.registrarEvento({ pagoId: p.id, tipo: 'CREADO', estadoNuevo: E.PENDIENTE, detalle: { montoCentimos: p.montoCentimos, venceEn: venceEn.toISOString() } }, ahora);
        return p;
      });
    } catch (e) {
      if (!(e instanceof PagoActivoExistenteError)) throw e;
      // Otra solicitud simultánea creó el intento: se devuelve el suyo cuando tenga enlace.
      const otro = await this.repo.activoDelPedido(pedido.id);
      if (otro?.estado === E.APROBADO) throw new PedidoYaPagadoError();
      if (otro?.urlCheckout) return otro;
      throw new ErrorDeConflicto('Ya se está preparando el pago de este pedido. Intente de nuevo en unos segundos.');
    }
  }
}

/** Último pago en línea del pedido del cliente (null si nunca intentó pagar en línea; 404 si el pedido no es suyo). */
export class ConsultarPagoDelPedido {
  constructor(private readonly config: ConfiguracionPagos, private readonly pedidos: PedidosParaPagosPort, private readonly repo: PagoRepository) {}
  async ejecutar(actor: Actor, pedidoId: unknown): Promise<RegistroPago | null> {
    const clienteId = exigirCliente(actor);
    if (!esUuid(pedidoId) || !(await this.pedidos.paraCliente(clienteId, pedidoId))) throw new ErrorNoEncontrado('El pedido no existe.');
    // Con los pagos en línea desactivados no se consulta la tabla (puede no existir aún); el pedido sigue mostrando si se
    // pagó en línea por su propio historial (PAGO_APROBADO).
    if (this.config.entorno === null) return null;
    return this.repo.ultimoDelPedido(pedidoId);
  }
}

/**
 * Al volver del checkout el cliente pide «verificar»: se consulta a la API de la pasarela por la referencia del intento y se
 * aplica lo que diga. La URL de retorno NUNCA cambia el estado por sí sola. Limitado a una consulta cada 10 s por pago.
 */
export class VerificarPagoDelPedido {
  private readonly ultimas = new Map<string, number>();
  constructor(
    private readonly consultar: ConsultarPagoDelPedido,
    private readonly repo: PagoRepository,
    private readonly pasarela: PasarelaPagoPort,
    private readonly sincronizar: SincronizarPago,
    private readonly s: ServiciosPagos,
  ) {}
  async ejecutar(actor: Actor, pedidoId: unknown): Promise<RegistroPago> {
    const pago = await this.consultar.ejecutar(actor, pedidoId);
    if (!pago) throw new PagoNoEncontradoError();
    const ahora = this.s.ahora().getTime();
    if (!ESTADOS_EN_CURSO.includes(pago.estado) && pago.estado !== E.RECHAZADO) return pago;
    if ((this.ultimas.get(pago.id) ?? 0) > ahora - 10_000) return pago;
    this.ultimas.set(pago.id, ahora);
    for (const pp of ordenar(await this.pasarela.buscarPagosPorReferencia(pago.id))) await this.sincronizar.aplicar(pp, 'VERIFICACION_CLIENTE');
    return (await this.repo.buscarPorId(pago.id))!;
  }
}

/** Primero los aprobados: así un rechazo anterior nunca tapa una aprobación de la misma preferencia. */
const ordenar = (lista: PagoProveedor[]) => [...lista].sort((a, b) => (a.estado === 'approved' ? -1 : 0) - (b.estado === 'approved' ? -1 : 0));

// ───────────────────────── Webhook ─────────────────────────

export interface NotificacionEntrante {
  xSignature: string | undefined;
  xRequestId: string | undefined;
  /** `data.id` de la QUERY de la URL (es lo que se firma). */
  dataIdQuery: string | undefined;
  tipoQuery: string | undefined;
  cuerpo: unknown;
}

export type ResultadoNotificacion = { estado: 'PROCESADA' | 'DUPLICADA' | 'IGNORADA'; detalle?: string } | { estado: 'FIRMA_INVALIDA'; motivo: string };

/**
 * Webhook de Mercado Pago (ADR-005 §5.3): 1) se registra (auditoría) y se verifica la firma; 2) se descarta si ya se
 * recibió (mismo x-request-id); 3) se CONSULTA el pago a la API — el cuerpo de la notificación no se usa como fuente del
 * estado —; 4) se sincroniza. Si la pasarela no responde, se lanza el error para que Mercado Pago reintente.
 */
export class ProcesarNotificacionMercadoPago {
  constructor(
    private readonly config: ConfiguracionPagos,
    private readonly repo: PagoRepository,
    private readonly pasarela: PasarelaPagoPort,
    private readonly sincronizar: SincronizarPago,
    private readonly s: ServiciosPagos,
  ) {}

  async ejecutar(n: NotificacionEntrante): Promise<ResultadoNotificacion> {
    // Sin pagos en línea configurados no hay secreto con qué validar: se rechaza sin escribir nada.
    if (this.config.entorno === null) return { estado: 'FIRMA_INVALIDA', motivo: 'SIN_SECRETO' };
    const ahora = this.s.ahora();
    const cuerpo = (n.cuerpo && typeof n.cuerpo === 'object' ? n.cuerpo : {}) as { type?: unknown; action?: unknown; data?: { id?: unknown } };
    const tipo = typeof cuerpo.type === 'string' ? cuerpo.type : (n.tipoQuery ?? null);
    const accion = typeof cuerpo.action === 'string' ? cuerpo.action.slice(0, 60) : null;
    const dataId = n.dataIdQuery ?? (typeof cuerpo.data?.id === 'string' || typeof cuerpo.data?.id === 'number' ? String(cuerpo.data.id) : undefined);
    const idSolicitud = (n.xRequestId ?? '').slice(0, 120) || `sin-request-id:${this.s.nuevoId()}`;
    const firma = verificarFirmaMercadoPago({ xSignature: n.xSignature, xRequestId: n.xRequestId, dataId: n.dataIdQuery, secreto: this.config.webhookSecreto, ahoraMs: ahora.getTime(), toleranciaMs: this.config.toleranciaFirmaMs });
    const registro = { id: this.s.nuevoId(), proveedor: PROVEEDOR, idSolicitud, tipo, accion, recursoId: dataId?.slice(0, 60) ?? null };

    if (!firma.valida) {
      // Se registra con una clave propia (una firma falsa no debe poder «ocupar» el id de una notificación legítima).
      await this.repo.registrarNotificacion({ ...registro, idSolicitud: `rechazada:${registro.id}`, firmaValida: false, resultado: 'FIRMA_INVALIDA', detalle: firma.motivo }, ahora);
      return { estado: 'FIRMA_INVALIDA', motivo: firma.motivo };
    }
    const { nueva } = await this.repo.registrarNotificacion({ ...registro, firmaValida: true, resultado: 'RECIBIDA' }, ahora);
    if (!nueva) return { estado: 'DUPLICADA' };
    if (tipo !== 'payment' || !dataId || !/^\d{1,30}$/.test(dataId)) {
      await this.repo.cerrarNotificacion(PROVEEDOR, idSolicitud, 'IGNORADA', `tipo ${tipo ?? '—'}`, this.s.ahora());
      return { estado: 'IGNORADA', detalle: 'no es un pago' };
    }
    try {
      const pp = await this.pasarela.consultarPago(dataId);
      const r = pp ? await this.sincronizar.aplicar(pp, 'WEBHOOK') : 'AJENO';
      await this.repo.cerrarNotificacion(PROVEEDOR, idSolicitud, r, null, this.s.ahora());
      return { estado: 'PROCESADA', detalle: r };
    } catch (e) {
      await this.repo.cerrarNotificacion(PROVEEDOR, idSolicitud, 'ERROR', e instanceof Error ? e.message.slice(0, 300) : 'desconocido', this.s.ahora());
      throw e;
    }
  }
}

// ───────────────────────── Reembolsos ─────────────────────────

/**
 * Envía a la pasarela los reembolsos solicitados (y reintenta los que fallaron por indisponibilidad). Cada uno lleva su
 * `clave` como X-Idempotency-Key: aunque dos procesos lo envíen a la vez, Mercado Pago devuelve el dinero una sola vez.
 */
export class ProcesarReembolsos {
  constructor(
    private readonly repo: PagoRepository,
    private readonly pasarela: PasarelaPagoPort,
    private readonly s: ServiciosPagos,
  ) {}

  async ejecutar(f: { pagoId?: string; lote?: number } = {}): Promise<{ aprobados: number; fallidos: number; pendientes: number }> {
    let aprobados = 0;
    let fallidos = 0;
    let pendientes = 0;
    for (const r of await this.repo.reembolsosPendientes(f.lote ?? 20, f.pagoId)) {
      try {
        const hecho = await this.pasarela.reembolsar({ pagoProveedorId: r.pagoProveedorId, montoCentimos: r.montoCentimos, claveIdempotencia: r.clave });
        await this.s.unidad(async () => {
          const ahora = this.s.ahora();
          const actual = await this.repo.bloquearReembolso(r.id);
          if (!actual || actual.estado === 'APROBADO') return;
          await this.repo.actualizarReembolso(r.id, { estado: 'APROBADO', reembolsoProveedorId: hecho.id, intentos: actual.intentos + 1, error: null }, ahora);
          const pago = await this.repo.bloquear(r.pagoId);
          if (pago && pago.pagoProveedorId === r.pagoProveedorId) {
            const total = Math.min(pago.montoCentimos, pago.montoReembolsadoCentimos + r.montoCentimos);
            // Reembolsado del todo ⇒ REEMBOLSADO (también un intento compensado, que había quedado CANCELADO o EXPIRADO).
            const estado = total >= pago.montoCentimos ? E.REEMBOLSADO : pago.estado;
            await this.repo.actualizar(pago.id, { montoReembolsadoCentimos: total, estado }, ahora);
            await this.repo.registrarEvento({ pagoId: pago.id, tipo: 'REEMBOLSO_APROBADO', estadoAnterior: pago.estado, estadoNuevo: estado, detalle: { motivo: r.motivo, montoCentimos: r.montoCentimos, reembolsoProveedorId: hecho.id } }, ahora);
          } else {
            await this.repo.registrarEvento({ pagoId: r.pagoId, tipo: 'REEMBOLSO_APROBADO', detalle: { motivo: r.motivo, montoCentimos: r.montoCentimos, pagoProveedorId: r.pagoProveedorId, reembolsoProveedorId: hecho.id } }, ahora);
          }
        });
        aprobados++;
      } catch (e) {
        const temporal = e instanceof ErrorServicioNoDisponible;
        await this.s.unidad(async () => {
          const ahora = this.s.ahora();
          await this.repo.actualizarReembolso(r.id, { estado: temporal ? 'SOLICITADO' : 'FALLIDO', intentos: r.intentos + 1, error: e instanceof Error ? e.message.slice(0, 300) : 'desconocido' }, ahora);
          await this.repo.registrarEvento({ pagoId: r.pagoId, tipo: temporal ? 'REEMBOLSO_REINTENTO' : 'REEMBOLSO_FALLIDO', detalle: { motivo: r.motivo, montoCentimos: r.montoCentimos, error: e instanceof Error ? e.message.slice(0, 200) : 'desconocido' } }, ahora);
        });
        if (temporal) pendientes++;
        else fallidos++;
      }
    }
    return { aprobados, fallidos, pendientes };
  }
}

// ───────────────────────── Conciliación ─────────────────────────

/**
 * Conciliación periódica (ADR-005 §10, «webhooks perdidos o retrasados»):
 * 1. Intentos en curso o rechazados: se consulta a la API por su referencia y se aplica lo que diga. Si siguen sin pago
 *    aprobado y venció su plazo (o el pedido ya no es pagable), se cierran como EXPIRADO o CANCELADO (sin dinero de por medio).
 * 2. Pagos aprobados con una parte cancelada o vencida por un puesto: se solicita la devolución de ESE subtotal.
 * 3. Se envían los reembolsos pendientes.
 */
export class ConciliarPagos {
  constructor(
    private readonly repo: PagoRepository,
    private readonly pasarela: PasarelaPagoPort,
    private readonly pedidos: PedidosParaPagosPort,
    private readonly sincronizar: SincronizarPago,
    private readonly reembolsos: ProcesarReembolsos,
    private readonly s: ServiciosPagos,
  ) {}

  /**
   * Concilia UN intento: aplica lo que diga la API y, si sigue sin pago aprobado y venció su plazo (o el pedido ya no es
   * pagable), lo cierra como EXPIRADO o CANCELADO. Devuelve el pago actualizado.
   */
  async conciliarUno(pagoId: string): Promise<RegistroPago | null> {
    const pago = await this.repo.buscarPorId(pagoId);
    if (!pago) return null;
    for (const pp of ordenar(await this.pasarela.buscarPagosPorReferencia(pago.id))) await this.sincronizar.aplicar(pp, 'CONCILIACION');
    const pedido = await this.pedidos.porId(pago.pedidoId);
    const pagable = !!pedido && pedido.subpedidos.every((sp) => sp.estado === 'ESPERANDO_PAGO');
    const vencido = pago.venceEn <= this.s.ahora();
    if (vencido || !pagable) {
      await this.s.unidad(async () => {
        const t = this.s.ahora();
        const actual = await this.repo.bloquear(pago.id);
        if (!actual || (!ESTADOS_EN_CURSO.includes(actual.estado) && actual.estado !== E.RECHAZADO)) return;
        const destino = vencido ? E.EXPIRADO : E.CANCELADO;
        await this.repo.actualizar(actual.id, { estado: destino }, t);
        await this.repo.registrarEvento({ pagoId: actual.id, tipo: 'CIERRE_SIN_PAGO', estadoAnterior: actual.estado, estadoNuevo: destino, detalle: { motivo: vencido ? 'PLAZO_VENCIDO' : 'PEDIDO_NO_PAGABLE' } }, t);
      });
    }
    return this.repo.buscarPorId(pago.id);
  }

  async ejecutar(lote = 50) {
    const ahora = this.s.ahora();
    let revisados = 0;
    let cerrados = 0;
    for (const pago of await this.repo.paraConciliar([E.PENDIENTE, E.EN_PROCESO, E.RECHAZADO], new Date(ahora.getTime() - 30_000), lote)) {
      revisados++;
      try {
        const r = await this.conciliarUno(pago.id);
        if (r && r.estado !== pago.estado && (r.estado === E.EXPIRADO || r.estado === E.CANCELADO)) cerrados++;
      } catch (e) {
        // Pasarela caída: se reintenta en el próximo ciclo; el resto del lote sigue.
        if (!(e instanceof ErrorServicioNoDisponible)) throw e;
      }
    }
    let reembolsosParciales = 0;
    for (const { pago, subpedidos } of await this.repo.aprobadosConPartesSinReembolso(lote)) {
      await this.s.unidad(async () => {
        const t = this.s.ahora();
        for (const sp of subpedidos) {
          const { creado } = await this.repo.solicitarReembolso({ id: this.s.nuevoId(), pagoId: pago.id, subpedidoId: sp.id, pagoProveedorId: pago.pagoProveedorId!, montoCentimos: sp.subtotalCentimos, motivo: `SUBPEDIDO_${sp.estado}`, clave: `SUBPEDIDO:${sp.id}` }, t);
          if (creado) {
            reembolsosParciales++;
            await this.repo.registrarEvento({ pagoId: pago.id, tipo: 'REEMBOLSO_SOLICITADO', detalle: { subpedidoId: sp.id, montoCentimos: sp.subtotalCentimos, motivo: `SUBPEDIDO_${sp.estado}` } }, t);
          }
        }
      });
    }
    const reembolsos = await this.reembolsos.ejecutar({ lote });
    return { revisados, cerrados, reembolsosParciales, reembolsos };
  }
}

// ───────────────────────── Administración ─────────────────────────

/** Listado de pagos para la administración (solo lectura; sin datos personales ni credenciales). */
export class ListarPagosAdministracion {
  constructor(private readonly repo: PagoRepository) {}
  async ejecutar(actor: Actor, f: { estado?: unknown; pagina?: number; limite?: number }): Promise<Pagina<RegistroPago>> {
    if (!esAdministrador(actor)) throw new ErrorProhibido('Solo la administración consulta los pagos.');
    if (f.estado !== undefined && !Object.values(E).includes(f.estado as EstadoPago)) throw new ErrorDeValidacion('El estado no es válido.');
    const { pagina, limite, desplazamiento } = paginar(f.pagina, f.limite, 50);
    const { items, total } = await this.repo.listar({ estado: f.estado as EstadoPago | undefined, limite, desplazamiento });
    return { datos: items, pagina, limite, total, totalPaginas: Math.ceil(total / limite) };
  }
}

export class ConciliarPagosAdministracion {
  constructor(private readonly conciliar: ConciliarPagos) {}
  ejecutar(actor: Actor) {
    if (!esAdministrador(actor)) throw new ErrorProhibido('Solo la administración ejecuta la conciliación.');
    return this.conciliar.ejecutar();
  }
}
