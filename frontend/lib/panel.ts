import type { Miga } from "@/components/NavegacionRuta";
import type { Rol } from "@/lib/tipos";

/** Nombre de la pantalla de inicio del panel según el rol (el mismo que usa el encabezado y el título de `/panel`). */
export const RAIZ_PANEL: Record<Exclude<Rol, "CLIENTE">, string> = {
  ADMINISTRADOR: "Administración",
  COMERCIANTE: "Mi puesto",
  TRABAJADOR_PUESTO: "Mi turno",
};

/**
 * Ruta completa de una pantalla del panel: la raíz (`/panel`, con el nombre que corresponde al rol) más los tramos propios.
 * Mientras el rol aún no se conoce (carga) la raíz se llama «Panel»: el enlace es el mismo.
 */
export const rutaPanel = (rol: Rol | undefined, resto: Miga[]): Miga[] => [
  { texto: rol && rol !== "CLIENTE" ? RAIZ_PANEL[rol] : "Panel", href: "/panel" },
  ...resto,
];
