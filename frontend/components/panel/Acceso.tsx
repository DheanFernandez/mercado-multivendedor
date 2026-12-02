"use client";

import type { ReactNode } from "react";
import { Aviso, Cargando, Contenedor } from "@/components/comun";
import type { Miga } from "@/components/NavegacionRuta";
import { useAcceso } from "@/lib/hooks";
import { rutaPanel } from "@/lib/panel";
import type { Perfil, Rol } from "@/lib/tipos";

/**
 * Muestra el contenido solo si el rol (leído por el backend) está permitido. Es UX: el servidor autoriza cada operación.
 * `ruta` son los tramos propios de la pantalla (sin la raíz del panel): mientras carga, si falla o si el acceso se deniega
 * sigue habiendo un «Volver» visible a las rutas que conducen a ella.
 */
export function Acceso({ roles, titulo, ruta, children }: { roles: Rol[]; titulo: string; ruta?: Miga[]; children: (perfil: Perfil) => ReactNode }) {
  const acceso = useAcceso(roles);
  const miga = (rol?: Rol) => (ruta ? rutaPanel(rol, ruta) : undefined);
  if (acceso.estado === "cargando") return <Contenedor titulo={titulo} ruta={miga()}><Cargando /></Contenedor>;
  if (acceso.estado === "error") return <Contenedor titulo={titulo} ruta={miga()}><Aviso tipo="error">{acceso.mensaje}</Aviso></Contenedor>;
  if (acceso.estado === "denegado") {
    return (
      <Contenedor titulo="Acceso restringido" ruta={miga(acceso.perfil.rol)}>
        <Aviso tipo="error">Su rol ({acceso.perfil.rol}) no tiene acceso a esta sección.</Aviso>
      </Contenedor>
    );
  }
  return <>{children(acceso.perfil)}</>;
}
