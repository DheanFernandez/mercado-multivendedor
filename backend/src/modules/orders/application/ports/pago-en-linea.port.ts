/**
 * Consulta del módulo Pagos que Pedidos necesita para una sola regla: un puesto NO puede empezar a preparar un pedido
 * mientras su pago en línea está en curso (ADR-005 §5.4: solo se prepara lo que la pasarela aprobó). Con pago presencial
 * (al recoger) no hay pago en curso y el flujo es el de siempre.
 */
export interface PagoEnLineaPort {
  /** true si el pedido tiene un pago en línea PENDIENTE o EN_PROCESO. */
  hayPagoEnCurso(pedidoId: string): Promise<boolean>;
}

export const PAGO_EN_LINEA_PORT = Symbol('PAGO_EN_LINEA_PORT');

/** Sin módulo de pagos (pruebas, o pagos en línea desactivados): nunca hay pago en curso. */
export const SIN_PAGOS_EN_LINEA: PagoEnLineaPort = { hayPagoEnCurso: async () => false };
