import { ErrorServicioNoDisponible } from '../../../shared/domain/errors.js';
import type { ConfiguracionPagos } from './configuracion.js';
import {
  PagoActivoExistenteError,
  type CambiosPago,
  type CheckoutCreado,
  type PagoProveedor,
  type PagoRepository,
  type PasarelaPagoPort,
  type PedidoParaPago,
  type PedidosParaPagosPort,
  type RegistroPago,
  type RegistroReembolso,
  type ReembolsoProveedor,
  type ResultadoAprobacion,
  type ServiciosPagos,
  type SolicitudCheckout,
} from './ports.js';
import { ESTADOS_ACTIVOS, type EstadoPago } from '../domain/estado-pago.js';

export const CONFIG: ConfiguracionPagos = {
  entorno: 'PRUEBA',
  accessToken: 'TEST-token',
  webhookSecreto: 'secreto-webhook',
  apiUrl: 'https://api.mercadopago.com',
  notificacionUrl: null,
  frontendUrl: 'http://localhost:3002',
  campoUrlCheckout: 'sandbox_init_point',
  toleranciaFirmaMs: 10 * 60_000,
  margenReservaMs: 15 * 60_000,
  cierreAntesDeReservaMs: 5 * 60_000,
  duracionCheckoutMs: 30 * 60_000,
  conciliacionSegundos: null,
};

/** Reloj controlable + ids deterministas + unidad de trabajo serializada (como los bloqueos FOR UPDATE). */
export class ServiciosFalsos implements ServiciosPagos {
  t = new Date('2026-12-02T15:00:00Z');
  private n = 0;
  private cola: Promise<unknown> = Promise.resolve();
  ahora() {
    return new Date(this.t);
  }
  avanzar(ms: number) {
    this.t = new Date(this.t.getTime() + ms);
  }
  nuevoId() {
    this.n++;
    return `00000000-0000-4000-8000-${String(this.n).padStart(12, '0')}`;
  }
  unidad<T>(trabajo: () => Promise<T>): Promise<T> {
    const r = this.cola.then(trabajo);
    this.cola = r.catch(() => undefined);
    return r;
  }
}

export class PagosEnMemoria implements PagoRepository {
  pagos = new Map<string, RegistroPago>();
  eventos: { pagoId: string; tipo: string; estadoAnterior?: EstadoPago | null; estadoNuevo?: EstadoPago | null; detalle?: Record<string, unknown> }[] = [];
  notificaciones = new Map<string, { resultado: string; firmaValida: boolean; detalle?: string | null }>();
  reembolsos = new Map<string, RegistroReembolso>();
  subpedidosCerrados: { pagoId: string; subpedidos: { id: string; subtotalCentimos: number; estado: string }[] }[] = [];

  async crear(p: Pick<RegistroPago, 'id' | 'pedidoId' | 'entorno' | 'montoCentimos' | 'moneda' | 'venceEn'>, ahora: Date) {
    if ([...this.pagos.values()].some((x) => x.pedidoId === p.pedidoId && ESTADOS_ACTIVOS.includes(x.estado))) throw new PagoActivoExistenteError();
    const r: RegistroPago = { ...p, estado: 'PENDIENTE', preferenciaId: null, urlCheckout: null, pagoProveedorId: null, estadoProveedor: null, detalleProveedor: null, montoReembolsadoCentimos: 0, creadoEn: ahora, actualizadoEn: ahora };
    this.pagos.set(p.id, r);
    return { ...r };
  }
  async bloquear(id: string) {
    const p = this.pagos.get(id);
    return p ? { ...p } : null;
  }
  async buscarPorId(id: string) {
    return this.bloquear(id);
  }
  async activoDelPedido(pedidoId: string) {
    const p = [...this.pagos.values()].find((x) => x.pedidoId === pedidoId && ESTADOS_ACTIVOS.includes(x.estado));
    return p ? { ...p } : null;
  }
  async ultimoDelPedido(pedidoId: string) {
    const lista = [...this.pagos.values()].filter((x) => x.pedidoId === pedidoId);
    const p = lista.find((x) => ESTADOS_ACTIVOS.includes(x.estado)) ?? lista.at(-1);
    return p ? { ...p } : null;
  }
  async actualizar(id: string, c: CambiosPago, ahora: Date) {
    const p = this.pagos.get(id)!;
    const n = { ...p, ...c, actualizadoEn: ahora };
    if (ESTADOS_ACTIVOS.includes(n.estado) && [...this.pagos.values()].some((x) => x.id !== id && x.pedidoId === n.pedidoId && ESTADOS_ACTIVOS.includes(x.estado))) throw new Error('índice único: dos pagos activos');
    if (n.montoReembolsadoCentimos > n.montoCentimos) throw new Error('CHECK: reembolsado > monto');
    this.pagos.set(id, n);
    return { ...n };
  }
  async registrarEvento(e: { pagoId: string; tipo: string; estadoAnterior?: EstadoPago | null; estadoNuevo?: EstadoPago | null; detalle?: Record<string, unknown> }) {
    this.eventos.push(e);
  }
  async paraConciliar(estados: readonly EstadoPago[], antesDe: Date, lote: number) {
    return [...this.pagos.values()].filter((p) => estados.includes(p.estado) && p.actualizadoEn <= antesDe).slice(0, lote);
  }
  async aprobadosConPartesSinReembolso() {
    return this.subpedidosCerrados
      .map(({ pagoId, subpedidos }) => ({ pago: this.pagos.get(pagoId)!, subpedidos: subpedidos.filter((s) => ![...this.reembolsos.values()].some((r) => r.subpedidoId === s.id)) }))
      .filter((x) => x.pago.estado === 'APROBADO' && x.subpedidos.length > 0);
  }
  async listar(f: { estado?: EstadoPago; limite: number; desplazamiento: number }) {
    const items = [...this.pagos.values()].filter((p) => !f.estado || p.estado === f.estado);
    return { items: items.slice(f.desplazamiento, f.desplazamiento + f.limite), total: items.length };
  }
  async registrarNotificacion(n: { proveedor: string; idSolicitud: string; firmaValida: boolean; resultado: string; detalle?: string }) {
    const k = `${n.proveedor}|${n.idSolicitud}`;
    if (this.notificaciones.has(k)) return { nueva: false };
    this.notificaciones.set(k, { resultado: n.resultado, firmaValida: n.firmaValida, detalle: n.detalle });
    return { nueva: true };
  }
  async cerrarNotificacion(proveedor: string, idSolicitud: string, resultado: string, detalle: string | null) {
    this.notificaciones.set(`${proveedor}|${idSolicitud}`, { ...this.notificaciones.get(`${proveedor}|${idSolicitud}`)!, resultado, detalle });
  }
  async solicitarReembolso(r: Omit<RegistroReembolso, 'estado' | 'reembolsoProveedorId' | 'intentos' | 'error'>) {
    if ([...this.reembolsos.values()].some((x) => x.clave === r.clave)) return { creado: false };
    this.reembolsos.set(r.id, { ...r, estado: 'SOLICITADO', reembolsoProveedorId: null, intentos: 0, error: null });
    return { creado: true };
  }
  async reembolsosPendientes(lote: number, pagoId?: string) {
    return [...this.reembolsos.values()].filter((r) => r.estado === 'SOLICITADO' && (!pagoId || r.pagoId === pagoId)).slice(0, lote).map((r) => ({ ...r }));
  }
  async bloquearReembolso(id: string) {
    const r = this.reembolsos.get(id);
    return r ? { ...r } : null;
  }
  async actualizarReembolso(id: string, c: Partial<Pick<RegistroReembolso, 'estado' | 'reembolsoProveedorId' | 'intentos' | 'error'>>) {
    this.reembolsos.set(id, { ...this.reembolsos.get(id)!, ...c });
  }
  async reembolsosDelPago(pagoId: string) {
    return [...this.reembolsos.values()].filter((r) => r.pagoId === pagoId);
  }
}

/** Pedidos falsos: dos puestos, reserva de 24 h. `aprobarPago` aplica las mismas reglas que la fachada real. */
export class PedidosFalsos implements PedidosParaPagosPort {
  aprobaciones = 0;
  anulaciones = 0;
  constructor(
    public pedido: PedidoParaPago,
    private readonly s: ServiciosFalsos,
  ) {}
  static crear(s: ServiciosFalsos, horasReserva = 24): PedidosFalsos {
    return new PedidosFalsos(
      {
        id: '11111111-1111-4111-8111-111111111111',
        codigo: 'PED-ABC123',
        clienteId: 'cliente-1',
        totalCentimos: 3750,
        reservaVenceEn: new Date(s.ahora().getTime() + horasReserva * 3_600_000),
        subpedidos: [
          { id: 'sp-a', puestoId: 'p-a', puestoCodigo: 'A-01', puestoNombre: 'Frutas Rosa', estado: 'ESPERANDO_PAGO', subtotalCentimos: 2500 },
          { id: 'sp-b', puestoId: 'p-b', puestoCodigo: 'B-02', puestoNombre: 'Verduras Juan', estado: 'ESPERANDO_PAGO', subtotalCentimos: 1250 },
        ],
      },
      s,
    );
  }
  async paraCliente(clienteId: string, pedidoId: string) {
    return clienteId === this.pedido.clienteId && pedidoId === this.pedido.id ? structuredClone(this.pedido) : null;
  }
  async porId(pedidoId: string) {
    return pedidoId === this.pedido.id ? structuredClone(this.pedido) : null;
  }
  async aprobarPago(): Promise<ResultadoAprobacion> {
    if (this.pedido.reservaVenceEn <= this.s.ahora()) return { aprobado: false, motivo: 'RESERVA_VENCIDA' };
    if (this.pedido.subpedidos.some((sp) => sp.estado !== 'ESPERANDO_PAGO')) return { aprobado: false, motivo: 'PEDIDO_NO_PAGABLE' };
    for (const sp of this.pedido.subpedidos) sp.estado = 'PAGO_APROBADO';
    this.aprobaciones++;
    return { aprobado: true };
  }
  async anularPorPago() {
    let n = 0;
    for (const sp of this.pedido.subpedidos) if (sp.estado === 'ESPERANDO_PAGO') (sp.estado = 'CANCELADO'), n++;
    this.anulaciones++;
    return n;
  }
}

/** Pasarela simulada: guarda lo que se le pide; los pagos «reales» se cargan con `registrarPago`. */
export class PasarelaFalsa implements PasarelaPagoPort {
  checkouts: SolicitudCheckout[] = [];
  pagos = new Map<string, PagoProveedor>();
  reembolsos: { pagoProveedorId: string; montoCentimos?: number; claveIdempotencia: string }[] = [];
  consultas = 0;
  fallarCheckout: Error | null = null;
  fallarReembolso: Error | null = null;
  private claves = new Map<string, ReembolsoProveedor>();

  async crearCheckout(s: SolicitudCheckout): Promise<CheckoutCreado> {
    if (this.fallarCheckout) throw this.fallarCheckout;
    this.checkouts.push(s);
    return { preferenciaId: `pref-${this.checkouts.length}`, urlCheckout: `https://sandbox.mercadopago.com.pe/checkout?pref=pref-${this.checkouts.length}` };
  }
  registrarPago(p: Partial<PagoProveedor> & { id: string; referencia: string }) {
    this.pagos.set(p.id, { estado: 'approved', detalle: 'accredited', montoCentimos: 3750, moneda: 'PEN', montoReembolsadoCentimos: 0, ...p });
  }
  async consultarPago(id: string) {
    this.consultas++;
    return this.pagos.get(id) ?? null;
  }
  async buscarPagosPorReferencia(referencia: string) {
    this.consultas++;
    return [...this.pagos.values()].filter((p) => p.referencia === referencia);
  }
  async reembolsar(d: { pagoProveedorId: string; montoCentimos?: number; claveIdempotencia: string }): Promise<ReembolsoProveedor> {
    if (this.fallarReembolso) throw this.fallarReembolso;
    // Como Mercado Pago: la misma X-Idempotency-Key devuelve el mismo reembolso, sin devolver dos veces.
    const previo = this.claves.get(d.claveIdempotencia);
    if (previo) return previo;
    this.reembolsos.push(d);
    const r = { id: `ref-${this.reembolsos.length}`, estado: 'approved', montoCentimos: d.montoCentimos ?? 0 };
    this.claves.set(d.claveIdempotencia, r);
    return r;
  }
}

export const caida = () => new ErrorServicioNoDisponible('Mercado Pago no respondió (HTTP 503).');
