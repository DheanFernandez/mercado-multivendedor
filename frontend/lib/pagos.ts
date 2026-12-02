import type { EstadoSubpedido, PagoEnLinea } from "@/lib/tipos";

/**
 * Presentación del pago en línea (Mercado Pago). Reglas:
 * - El estado lo fija el BACKEND consultando a la pasarela; volver del checkout no prueba nada.
 * - En entorno PRUEBA el dinero es simulado y se dice siempre: nunca se presenta como un cobro real.
 */
export type TonoPago = "pendiente" | "proceso" | "ok" | "error" | "neutro";

export interface PresentacionPago {
  titulo: string;
  detalle: string;
  tono: TonoPago;
  /** Se puede (re)abrir el checkout con este enlace. */
  continuar: string | null;
  /** Se puede crear un intento nuevo (el anterior terminó sin cobro). */
  reintentar: boolean;
  /** Tiene sentido pedir al backend que consulte a Mercado Pago. */
  verificar: boolean;
}

export const ETIQUETA_PRUEBA = "Modo de prueba · sin dinero real";

/** Con espacio de no separación: «S/» nunca queda en otra línea que el importe. */
const soles = (s: string) => `S/ ${s}`;

export function presentarPago(p: PagoEnLinea, ahora: Date = new Date()): PresentacionPago {
  const vigente = !!p.urlCheckout && new Date(p.venceEn) > ahora;
  const prueba = p.entorno === "PRUEBA";
  const base = { continuar: null, reintentar: false, verificar: false };
  switch (p.estado) {
    case "PENDIENTE":
      return vigente
        ? { ...base, titulo: "Pago pendiente", detalle: "Aún no recibimos la confirmación de Mercado Pago. Si ya pagó, verifique el estado.", tono: "pendiente", continuar: p.urlCheckout, verificar: true }
        : { ...base, titulo: "Pago pendiente", detalle: "El enlace de pago está venciendo. Verifique el estado o pague al recoger.", tono: "pendiente", verificar: true };
    case "EN_PROCESO":
      return { ...base, titulo: "Pago en proceso", detalle: "Mercado Pago está revisando el pago. Le mostraremos el resultado aquí.", tono: "proceso", verificar: true };
    case "APROBADO":
      return {
        ...base,
        titulo: prueba ? "Pago de prueba aprobado" : "Pago aprobado",
        detalle:
          (prueba ? `Mercado Pago aprobó un pago SIMULADO de ${soles(p.monto)}: no se cobró dinero real. ` : `Mercado Pago confirmó el pago de ${soles(p.monto)}. `) +
          (p.montoReembolsado !== "0.00" ? `Se devolvieron ${soles(p.montoReembolsado)} por partes canceladas.` : "Los puestos no le cobrarán al recoger."),
        tono: "ok",
      };
    case "RECHAZADO":
      return vigente
        ? { ...base, titulo: "Pago rechazado", detalle: "Mercado Pago rechazó el pago. Puede intentarlo con otro medio o pagar al recoger.", tono: "error", continuar: p.urlCheckout, verificar: true }
        : { ...base, titulo: "Pago rechazado", detalle: "Mercado Pago rechazó el pago. Puede intentarlo de nuevo o pagar al recoger.", tono: "error", reintentar: true };
    case "EXPIRADO":
      return { ...base, titulo: "Enlace de pago vencido", detalle: "No se cobró nada. Puede generar un enlace nuevo o pagar al recoger.", tono: "neutro", reintentar: true };
    case "CANCELADO":
      return { ...base, titulo: "Pago en línea cancelado", detalle: "No se cobró nada en línea. El pedido se paga al recoger.", tono: "neutro", reintentar: true };
    case "REEMBOLSADO":
      return {
        ...base,
        titulo: prueba ? "Pago de prueba devuelto" : "Pago devuelto",
        detalle: `Mercado Pago devolvió ${soles(p.montoReembolsado)}${prueba ? " (simulado, sin dinero real)" : ""}. ${p.montoReembolsado === p.monto ? "El pedido no se entrega como pagado." : ""}`.trim(),
        tono: "neutro",
      };
  }
}

/**
 * ¿Se le ofrece al cliente pagar este pedido en línea? Solo si Mercado Pago está disponible, ningún puesto lo empezó a
 * gestionar y no hay ya un intento en curso o aprobado. El backend lo vuelve a validar (reserva vigente con margen).
 */
export function puedePagarEnLinea(disponible: boolean, estados: EstadoSubpedido[], pago: PagoEnLinea | null): boolean {
  if (!disponible || estados.length === 0 || !estados.every((e) => e === "ESPERANDO_PAGO")) return false;
  return !pago || ["EXPIRADO", "CANCELADO"].includes(pago.estado) || (pago.estado === "RECHAZADO" && !pago.urlCheckout);
}

/** Estados en los que conviene seguir consultando al volver del checkout. */
export const pagoSinResultado = (p: PagoEnLinea | null) => !!p && (p.estado === "PENDIENTE" || p.estado === "EN_PROCESO");
