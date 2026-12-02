import { useSyncExternalStore } from "react";

/**
 * Contador del carrito para el encabezado (la «notificación» sobre el icono). Es estado de interfaz de la pestaña: la fuente
 * de verdad sigue siendo la API (`totalProductos` de cada respuesta del carrito, que cuenta artículos: una fracción de kilo
 * cuenta como uno). Lo alimentan las propias funciones de `lib/api.ts` que devuelven el carrito, de modo que cualquier lugar
 * que agregue, cambie o quite productos lo actualiza sin conectarse con el encabezado.
 *
 * - `cantidad`: `null` mientras no se conoce (visitante o aún sin consultar); si no, el total de artículos.
 * - `pulso`: se incrementa cada vez que el total SUBE; el encabezado lo usa como `key` para repetir la animación de aviso.
 */
export interface EstadoContador {
  cantidad: number | null;
  pulso: number;
}

let estado: EstadoContador = { cantidad: null, pulso: 0 };
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());

/** Fija el total. Solo anima («pulso») si ya se conocía un total anterior y el nuevo es mayor. */
export function publicarCantidad(total: number) {
  const nuevo = Math.max(0, Math.trunc(total));
  if (estado.cantidad === nuevo) return;
  const sube = estado.cantidad !== null && nuevo > estado.cantidad;
  estado = { cantidad: nuevo, pulso: sube ? estado.pulso + 1 : estado.pulso };
  avisar();
}

/** Toma el total de una respuesta del carrito (la forma mínima que necesita). */
export const publicarCarrito = (carrito: { totalProductos: number }) => publicarCantidad(carrito.totalProductos);

/** Olvida el total (cierre de sesión o cambio de cuenta): el siguiente que llegue no se anima. */
export function reiniciarContador() {
  if (estado.cantidad === null && estado.pulso === 0) return;
  estado = { cantidad: null, pulso: 0 };
  avisar();
}

const suscribir = (f: () => void) => {
  oyentes.add(f);
  return () => {
    oyentes.delete(f);
  };
};
const instantanea = () => estado;

export const useContadorCarrito = (): EstadoContador => useSyncExternalStore(suscribir, instantanea, instantanea);
