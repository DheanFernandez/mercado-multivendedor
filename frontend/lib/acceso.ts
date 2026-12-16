import type { Rol } from "@/lib/tipos";

/** Intención elegida en la pantalla de acceso. Es solo una preferencia de navegación: nunca concede permisos. */
export type Modo = "comprar" | "vender";

export const ROLES_DE_VENTA: readonly Rol[] = ["COMERCIANTE", "TRABAJADOR_PUESTO", "ADMINISTRADOR"];

export const leerModo = (valor: string | null | undefined): Modo => (valor === "vender" ? "vender" : "comprar");

/** Solo rutas internas relativas (evita redirecciones abiertas como `//otro.sitio` o `https://…`). */
export function rutaSegura(valor: string | null | undefined): string | null {
  if (!valor || !valor.startsWith("/") || valor.startsWith("//") || valor.includes("\\")) return null;
  // La normalización del navegador puede retirar tabulaciones y saltos de línea.
  const base = "https://mercado.invalid";
  const url = new URL(valor, base);
  return url.origin === base ? valor : null;
}

/** Inicio de cada rol con permisos comerciales. */
export function inicioDelPanel(rol: Rol): string {
  if (rol === "TRABAJADOR_PUESTO") return "/panel/inventario";
  return "/panel";
}

export type Destino =
  | { tipo: "ir"; ruta: string }
  /** El rol (leído del backend) no corresponde a la intención: se informa, sin redirigir ni conceder nada. */
  | { tipo: "sin-puesto" }
  | { tipo: "cuenta-de-venta"; panel: string };

/**
 * A dónde ir tras iniciar sesión. Decide SOLO con el rol que devolvió `GET /api/v1/auth/me` (PostgreSQL): elegir
 * «Quiero vender» con una cuenta de comprador no abre el panel; el backend, además, rechaza cada operación no permitida.
 */
export function destinoTrasIngreso(modo: Modo, rol: Rol, siguiente?: string | null): Destino {
  const esVenta = ROLES_DE_VENTA.includes(rol);
  if (modo === "vender") return esVenta ? { tipo: "ir", ruta: inicioDelPanel(rol) } : { tipo: "sin-puesto" };
  if (rol === "CLIENTE") return { tipo: "ir", ruta: rutaSegura(siguiente) ?? "/" };
  return { tipo: "cuenta-de-venta", panel: inicioDelPanel(rol) };
}
