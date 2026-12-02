/** Estados del pago en línea (ADR-005 §5.4). */
export const EstadoPago = {
  PENDIENTE: 'PENDIENTE',
  EN_PROCESO: 'EN_PROCESO',
  APROBADO: 'APROBADO',
  RECHAZADO: 'RECHAZADO',
  EXPIRADO: 'EXPIRADO',
  CANCELADO: 'CANCELADO',
  REEMBOLSADO: 'REEMBOLSADO',
} as const;
export type EstadoPago = (typeof EstadoPago)[keyof typeof EstadoPago];

const E = EstadoPago;
/** Mientras está activo, el pedido no admite otro pago ni que un puesto empiece a prepararlo. */
export const ESTADOS_ACTIVOS: readonly EstadoPago[] = [E.PENDIENTE, E.EN_PROCESO, E.APROBADO];
export const ESTADOS_EN_CURSO: readonly EstadoPago[] = [E.PENDIENTE, E.EN_PROCESO];

/**
 * Estado de un pago de la pasarela (`status` de `GET /v1/payments/{id}`) → estado del intento. Desconocido ⇒ null (se
 * registra y no se cambia nada). `charged_back` (contracargo) también deja el dinero fuera del vendedor: REEMBOLSADO.
 */
export function estadoDesdeProveedor(status: unknown): EstadoPago | null {
  switch (status) {
    case 'approved':
      return E.APROBADO;
    case 'pending':
    case 'in_process':
    case 'authorized':
    case 'in_mediation':
      return E.EN_PROCESO;
    case 'rejected':
      return E.RECHAZADO;
    case 'cancelled':
      return E.CANCELADO;
    case 'refunded':
    case 'charged_back':
      return E.REEMBOLSADO;
    default:
      return null;
  }
}

/**
 * Transiciones del INTENTO (una preferencia puede recibir varios pagos de la pasarela: uno rechazado y luego otro aprobado).
 * EXPIRADO y CANCELADO admiten APROBADO solo para registrar una aprobación tardía, que el caso de uso compensa con un
 * reembolso: nunca se entrega un pedido cuya reserva ya se liberó.
 */
const TRANSICIONES: ReadonlyMap<EstadoPago, readonly EstadoPago[]> = new Map([
  [E.PENDIENTE, [E.EN_PROCESO, E.APROBADO, E.RECHAZADO, E.EXPIRADO, E.CANCELADO]],
  [E.EN_PROCESO, [E.APROBADO, E.RECHAZADO, E.EXPIRADO, E.CANCELADO]],
  [E.RECHAZADO, [E.EN_PROCESO, E.APROBADO, E.EXPIRADO, E.CANCELADO]],
  [E.APROBADO, [E.REEMBOLSADO]],
  // Un intento cerrado puede recibir una aprobación tardía (se aplica o se compensa) y su posterior reembolso.
  [E.EXPIRADO, [E.APROBADO, E.REEMBOLSADO]],
  [E.CANCELADO, [E.APROBADO, E.REEMBOLSADO]],
  [E.REEMBOLSADO, []],
]);

export const puedeTransicionarPago = (desde: EstadoPago, hacia: EstadoPago) => TRANSICIONES.get(desde)?.includes(hacia) ?? false;
