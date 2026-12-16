import type { EstadoGeneral, EstadoPago, EstadoSubpedido, Rol } from "@/lib/tipos";

/** Textos para el cliente y el puesto. «Recibido» deja claro que aún no hay pago: se paga al recoger. */
export const ESTADO_PEDIDO: Record<EstadoGeneral, { texto: string; tono: "pendiente" | "curso" | "listo" | "hecho" | "fin" }> = {
  ESPERANDO_PAGO: { texto: "Recibido", tono: "pendiente" },
  PAGO_APROBADO: { texto: "Pago aprobado", tono: "curso" },
  EN_PREPARACION: { texto: "En preparación", tono: "curso" },
  LISTO_PARA_RETIRO: { texto: "Listo para recoger", tono: "listo" },
  ENTREGADO: { texto: "Entregado", tono: "hecho" },
  EXPIRADO: { texto: "Venció sin recoger", tono: "fin" },
  CANCELADO: { texto: "Cancelado", tono: "fin" },
  MIXTO: { texto: "Varios estados", tono: "curso" },
};

export const CLASES_TONO = {
  pendiente: "bg-crema-200 text-tinta",
  curso: "bg-amber-100 text-amber-900",
  listo: "bg-marca-600 text-white",
  hecho: "bg-marca-100 text-marca-800",
  fin: "bg-crema-100 text-tinta-suave ring-1 ring-crema-200",
} as const;

export const PAGO: Record<EstadoPago, string> = {
  PENDIENTE_EN_PUESTO: "Se paga en el puesto al recoger",
  COBRADO_EN_PUESTO: "Cobrado en el puesto",
  SIN_COBRO: "Sin cobro",
  PAGADO_EN_LINEA: "Pagado con Mercado Pago",
  REEMBOLSO_EN_LINEA: "Se devuelve con Mercado Pago",
};

/** Pasos visibles del recojo presencial (en orden). */
export const PASOS: { estado: EstadoSubpedido; texto: string }[] = [
  { estado: "ESPERANDO_PAGO", texto: "Recibido" },
  { estado: "EN_PREPARACION", texto: "Preparando" },
  { estado: "LISTO_PARA_RETIRO", texto: "Listo" },
  { estado: "ENTREGADO", texto: "Entregado" },
];

export const pasoAlcanzado = (estado: EstadoSubpedido) => {
  if (estado === "PAGO_APROBADO") return 0;
  const i = PASOS.findIndex((p) => p.estado === estado);
  return i;
};

export interface Accion {
  estado: EstadoSubpedido;
  texto: string;
  /** Acciones irreversibles: piden confirmación. */
  confirmar?: string;
  peligro?: boolean;
}

/**
 * Siguiente paso que puede dar el puesto. Es solo orientación de la interfaz: el servidor vuelve a comprobar el rol, la
 * propiedad del puesto y la transición. El trabajador no cancela; el administrador solo consulta.
 */
export function accionesDelPuesto(estado: EstadoSubpedido, rol: Rol, subtotal: string, pago?: EstadoPago): Accion[] {
  if (rol !== "COMERCIANTE" && rol !== "TRABAJADOR_PUESTO") return [];
  // Pagado en línea: el puesto entrega sin cobrar (nunca se cobra dos veces).
  const pagado = pago === "PAGADO_EN_LINEA";
  const entregar: Accion = pagado
    ? { estado: "ENTREGADO", texto: "Entregar (ya pagado en línea)", confirmar: "¿Entregó el pedido? Ya está pagado con Mercado Pago: no cobre nada." }
    : { estado: "ENTREGADO", texto: `Entregar y cobrar S/ ${subtotal}`, confirmar: `¿Entregó el pedido y cobró S/ ${subtotal}?` };
  const avance: Accion | null =
    estado === "ESPERANDO_PAGO" || estado === "PAGO_APROBADO"
      ? { estado: "EN_PREPARACION", texto: "Empezar a preparar" }
      : estado === "EN_PREPARACION"
        ? { estado: "LISTO_PARA_RETIRO", texto: "Marcar listo para recoger" }
        : estado === "LISTO_PARA_RETIRO"
          ? entregar
          : null;
  const activo = estado === "ESPERANDO_PAGO" || estado === "PAGO_APROBADO" || estado === "EN_PREPARACION" || estado === "LISTO_PARA_RETIRO";
  const cancelar: Accion | null =
    rol === "COMERCIANTE" && activo
      ? {
          estado: "CANCELADO",
          texto: "Cancelar",
          confirmar: pagado ? "¿Cancelar este pedido? Se libera el stock y se devuelve al cliente lo que pagó por esta parte." : "¿Cancelar este pedido? Se libera el stock reservado.",
          peligro: true,
        }
      : null;
  return [avance, cancelar].filter((a): a is Accion => a !== null);
}

/** El cliente puede cancelar mientras algún puesto no haya empezado a prepararlo. */
export const clienteCancelable = (estados: EstadoSubpedido[]) => estados.some((e) => e === "ESPERANDO_PAGO");

const CLAVE_CHECKOUT = "mercado:clave-checkout";

/**
 * Clave de idempotencia del checkout: la misma en los reintentos (doble clic, red caída, recarga), una nueva tras un
 * pedido confirmado. Así un reintento nunca crea un segundo pedido.
 */
export function claveCheckout(almacen: Pick<Storage, "getItem" | "setItem"> = sessionStorage): string {
  const actual = almacen.getItem(CLAVE_CHECKOUT);
  if (actual && /^[A-Za-z0-9:_.-]{1,100}$/.test(actual)) return actual;
  const nueva = `checkout:${crypto.randomUUID()}`;
  almacen.setItem(CLAVE_CHECKOUT, nueva);
  return nueva;
}

export const olvidarClaveCheckout = (almacen: Pick<Storage, "removeItem"> = sessionStorage) => almacen.removeItem(CLAVE_CHECKOUT);

const fecha = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeStyle: "short" });
export const fechaPedido = (iso: string) => fecha.format(new Date(iso));
