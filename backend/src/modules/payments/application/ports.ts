import type { EstadoPago } from '../domain/estado-pago.js';

// ───────────── Pasarela (adaptador de salida: Mercado Pago) ─────────────

export interface ItemCheckout {
  id: string;
  titulo: string;
  montoCentimos: number;
}

export interface SolicitudCheckout {
  /** Referencia externa = id del intento de pago. */
  referencia: string;
  descripcion: string;
  items: ItemCheckout[];
  /** Ya no se acepta el pago después de esta fecha. */
  venceEn: Date;
  urlsRetorno: { exito: string; pendiente: string; fallo: string };
  urlNotificacion: string | null;
  claveIdempotencia: string;
}

export interface CheckoutCreado {
  preferenciaId: string;
  urlCheckout: string;
}

/** Un pago tal como lo informa la API de la pasarela (`GET /v1/payments/{id}`), con importes en céntimos. */
export interface PagoProveedor {
  id: string;
  estado: string;
  detalle: string | null;
  referencia: string | null;
  montoCentimos: number;
  moneda: string;
  montoReembolsadoCentimos: number;
}

export interface ReembolsoProveedor {
  id: string;
  estado: string;
  montoCentimos: number;
}

/** Puerto de la pasarela (ADR-005 §5.5). Ningún otro módulo conoce la API de Mercado Pago. */
export interface PasarelaPagoPort {
  crearCheckout(s: SolicitudCheckout): Promise<CheckoutCreado>;
  /** null si la pasarela no conoce ese pago (404). */
  consultarPago(id: string): Promise<PagoProveedor | null>;
  buscarPagosPorReferencia(referencia: string): Promise<PagoProveedor[]>;
  /** Sin `montoCentimos`: reembolso total. `claveIdempotencia` evita reembolsar dos veces. */
  reembolsar(d: { pagoProveedorId: string; montoCentimos?: number; claveIdempotencia: string }): Promise<ReembolsoProveedor>;
}

export const PASARELA_PAGO_PORT = Symbol('PASARELA_PAGO_PORT');

// ───────────── Persistencia ─────────────

export interface RegistroPago {
  id: string;
  pedidoId: string;
  entorno: 'PRUEBA' | 'PRODUCCION';
  estado: EstadoPago;
  montoCentimos: number;
  moneda: string;
  preferenciaId: string | null;
  urlCheckout: string | null;
  pagoProveedorId: string | null;
  estadoProveedor: string | null;
  detalleProveedor: string | null;
  montoReembolsadoCentimos: number;
  venceEn: Date;
  creadoEn: Date;
  actualizadoEn: Date;
}

export type CambiosPago = Partial<Pick<RegistroPago, 'estado' | 'preferenciaId' | 'urlCheckout' | 'pagoProveedorId' | 'estadoProveedor' | 'detalleProveedor' | 'montoReembolsadoCentimos'>>;

export interface RegistroReembolso {
  id: string;
  pagoId: string;
  subpedidoId: string | null;
  pagoProveedorId: string;
  montoCentimos: number;
  motivo: string;
  clave: string;
  estado: 'SOLICITADO' | 'APROBADO' | 'FALLIDO';
  reembolsoProveedorId: string | null;
  intentos: number;
  error: string | null;
}

/** Ya hay un pago activo para el pedido (índice único parcial): carrera entre dos solicitudes simultáneas. */
export class PagoActivoExistenteError extends Error {
  constructor() {
    super('Ya existe un pago activo para el pedido.');
  }
}

export interface PagoRepository {
  /** Lanza `PagoActivoExistenteError` si el pedido ya tiene un pago activo. */
  crear(p: Pick<RegistroPago, 'id' | 'pedidoId' | 'entorno' | 'montoCentimos' | 'moneda' | 'venceEn'>, ahora: Date): Promise<RegistroPago>;
  /** FOR UPDATE: solo dentro de una unidad de trabajo. */
  bloquear(id: string): Promise<RegistroPago | null>;
  buscarPorId(id: string): Promise<RegistroPago | null>;
  activoDelPedido(pedidoId: string): Promise<RegistroPago | null>;
  ultimoDelPedido(pedidoId: string): Promise<RegistroPago | null>;
  actualizar(id: string, cambios: CambiosPago, ahora: Date): Promise<RegistroPago>;
  registrarEvento(e: { pagoId: string; tipo: string; estadoAnterior?: EstadoPago | null; estadoNuevo?: EstadoPago | null; detalle?: Record<string, unknown> }, ahora: Date): Promise<void>;
  /** Pagos en `estados` sin cambios desde `antesDe` (conciliación). */
  paraConciliar(estados: readonly EstadoPago[], antesDe: Date, lote: number): Promise<RegistroPago[]>;
  /** Pagos APROBADOS con algún subpedido cancelado o vencido que aún no tiene reembolso (devolución parcial). */
  aprobadosConPartesSinReembolso(lote: number): Promise<{ pago: RegistroPago; subpedidos: { id: string; subtotalCentimos: number; estado: string }[] }[]>;
  listar(f: { estado?: EstadoPago; limite: number; desplazamiento: number }): Promise<{ items: RegistroPago[]; total: number }>;

  /** Registra una notificación; `nueva: false` si ese `idSolicitud` ya se había recibido (duplicado). */
  registrarNotificacion(n: { id: string; proveedor: string; idSolicitud: string; tipo: string | null; accion: string | null; recursoId: string | null; firmaValida: boolean; resultado: string; detalle?: string }, ahora: Date): Promise<{ nueva: boolean }>;
  cerrarNotificacion(proveedor: string, idSolicitud: string, resultado: string, detalle: string | null, ahora: Date): Promise<void>;

  /** Crea el reembolso si su `clave` no existe (idempotente). */
  solicitarReembolso(r: Omit<RegistroReembolso, 'estado' | 'reembolsoProveedorId' | 'intentos' | 'error'>, ahora: Date): Promise<{ creado: boolean }>;
  reembolsosPendientes(lote: number, pagoId?: string): Promise<RegistroReembolso[]>;
  bloquearReembolso(id: string): Promise<RegistroReembolso | null>;
  actualizarReembolso(id: string, cambios: Partial<Pick<RegistroReembolso, 'estado' | 'reembolsoProveedorId' | 'intentos' | 'error'>>, ahora: Date): Promise<void>;
  reembolsosDelPago(pagoId: string): Promise<RegistroReembolso[]>;
}

export const PAGO_REPOSITORY = Symbol('PAGO_REPOSITORY');

// ───────────── Pedidos (API pública del módulo Pedidos) ─────────────

export interface SubpedidoParaPago {
  id: string;
  puestoId: string;
  puestoCodigo: string;
  puestoNombre: string;
  estado: string;
  subtotalCentimos: number;
}
export interface PedidoParaPago {
  id: string;
  codigo: string;
  clienteId: string;
  totalCentimos: number;
  reservaVenceEn: Date;
  subpedidos: SubpedidoParaPago[];
}
export type ResultadoAprobacion = { aprobado: true } | { aprobado: false; motivo: 'RESERVA_VENCIDA' | 'PEDIDO_NO_PAGABLE' | 'PEDIDO_NO_ENCONTRADO' };

export interface PedidosParaPagosPort {
  paraCliente(clienteId: string, pedidoId: string): Promise<PedidoParaPago | null>;
  porId(pedidoId: string): Promise<PedidoParaPago | null>;
  /** Dentro de la unidad de trabajo del llamador. */
  aprobarPago(pedidoId: string): Promise<ResultadoAprobacion>;
  /** Dentro de la unidad de trabajo del llamador. */
  anularPorPago(pedidoId: string): Promise<number>;
}

export const PEDIDOS_PARA_PAGOS_PORT = Symbol('PEDIDOS_PARA_PAGOS_PORT');

// ───────────── Infraestructura común ─────────────

export interface ServiciosPagos {
  ahora(): Date;
  nuevoId(): string;
  unidad<T>(trabajo: () => Promise<T>): Promise<T>;
}

export const SERVICIOS_PAGOS = Symbol('SERVICIOS_PAGOS');
