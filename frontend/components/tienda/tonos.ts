import type { ClaveCategoria } from "@/lib/catalogo";

/**
 * Tono decorativo de cada tipo de categoría (spec 004, E4): ficha gris claro (estilo de la referencia) e icono de un color afín. Solo decoración; el
 * nombre de la categoría siempre aparece como texto. Los iconos no son texto: basta un contraste ≥ 3:1 con su fondo.
 * `tinte`: fondo suave del espacio de la foto cuando el puesto aún no publicó una (tarjeta y detalle); nunca simula una foto.
 */
export const TONOS: Record<ClaveCategoria | "todas", { fondo: string; icono: string; tinte: string }> = {
  todas: { fondo: "bg-crema-200", icono: "text-marca-700", tinte: "bg-crema-200" },
  frutas: { fondo: "bg-crema-200", icono: "text-[#b4532a]", tinte: "bg-[#fbeee6]" },
  verduras: { fondo: "bg-crema-200", icono: "text-marca-700", tinte: "bg-[#e6f4ea]" },
  hortalizas: { fondo: "bg-crema-200", icono: "text-[#a65611]", tinte: "bg-[#fbefe2]" },
  tuberculos: { fondo: "bg-crema-200", icono: "text-[#8a5a2b]", tinte: "bg-[#f5ece2]" },
  abarrotes: { fondo: "bg-crema-200", icono: "text-[#6b5a3e]", tinte: "bg-[#f2eee6]" },
  lacteos: { fondo: "bg-crema-200", icono: "text-[#3e6a8a]", tinte: "bg-[#e7eff6]" },
  carnes: { fondo: "bg-crema-200", icono: "text-[#a23b3b]", tinte: "bg-[#f8e8e7]" },
  pescados: { fondo: "bg-crema-200", icono: "text-[#2f6e86]", tinte: "bg-[#e4f0f3]" },
  panaderia: { fondo: "bg-crema-200", icono: "text-[#9a6324]", tinte: "bg-[#f7ede0]" },
  huevos: { fondo: "bg-crema-200", icono: "text-[#97691b]", tinte: "bg-[#f8f0dc]" },
  granos: { fondo: "bg-crema-200", icono: "text-[#7d6a2e]", tinte: "bg-[#f2efe0]" },
  otra: { fondo: "bg-crema-200", icono: "text-tinta-suave", tinte: "bg-crema-200" },
};
