import type { EstadoPublicacion } from "@/lib/tipos";

/**
 * Lo que ve el comerciante sobre un producto: el estado de publicación (borrador, publicado, oculto) y, si está publicado, si
 * hay existencias. «Agotado» NO es un estado guardado: es publicado sin existencias disponibles (visible, pero sin compra).
 * «Oculto» (DESACTIVADO) no se ve en el catálogo aunque haya existencias.
 */
export type ClaveSituacion = "BORRADOR" | "OCULTO" | "PUBLICADO" | "AGOTADO";

export interface SituacionProducto {
  clave: ClaveSituacion;
  texto: string;
  /** Una frase que explica qué significa para el cliente. */
  explicacion: string;
  clases: string;
}

const SITUACIONES: Record<ClaveSituacion, SituacionProducto> = {
  BORRADOR: {
    clave: "BORRADOR",
    texto: "Borrador",
    explicacion: "Todavía no se ve en el catálogo. Puede completarlo y publicarlo cuando quiera.",
    clases: "bg-crema-100 text-tinta-media ring-crema-300",
  },
  OCULTO: {
    clave: "OCULTO",
    texto: "Oculto",
    explicacion: "No se ve en el catálogo, aunque tenga existencias. Puede volver a publicarlo cuando quiera.",
    clases: "bg-amber-100 text-amber-900 ring-amber-300",
  },
  PUBLICADO: {
    clave: "PUBLICADO",
    texto: "Publicado",
    explicacion: "Se ve en el catálogo y los clientes pueden comprarlo.",
    clases: "bg-marca-100 text-marca-800 ring-marca-300",
  },
  AGOTADO: {
    clave: "AGOTADO",
    texto: "Agotado",
    explicacion: "Se ve en el catálogo como Agotado y no se puede comprar hasta que agregue existencias.",
    clases: "bg-orange-100 text-orange-900 ring-orange-300",
  },
};

/** `disponible`: unidades disponibles (físico − reservado); `null`/`undefined` si todavía no se conoce. */
export function situacionProducto(estado: EstadoPublicacion, disponible: number | null | undefined): SituacionProducto {
  if (estado === "BORRADOR") return SITUACIONES.BORRADOR;
  if (estado === "DESACTIVADO") return SITUACIONES.OCULTO;
  return disponible !== null && disponible !== undefined && disponible <= 0 ? SITUACIONES.AGOTADO : SITUACIONES.PUBLICADO;
}
