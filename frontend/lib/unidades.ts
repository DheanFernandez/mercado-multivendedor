/**
 * Unidad de venta sugerida al crear un producto. Es solo una sugerencia: el comerciante puede elegir otra de las unidades
 * que ya existen en el sistema (unidad, kilogramo, gramo, litro, docena, manojo, paquete). No se inventan unidades ni
 * equivalencias (cajas, sacos, botellas): esos casos se expresan con «unidad» o «paquete» y el texto de presentación.
 */
export type UnidadVentaCodigo = "UNIDAD" | "KILOGRAMO" | "GRAMO" | "LITRO" | "DOCENA" | "MANOJO" | "PAQUETE";

const POR_CATEGORIA: Record<string, UnidadVentaCodigo> = {
  frutas: "KILOGRAMO",
  verduras: "KILOGRAMO",
  tuberculos: "KILOGRAMO",
  "menestras-y-granos": "KILOGRAMO",
  "carnes-y-aves": "KILOGRAMO",
  "pescados-y-mariscos": "KILOGRAMO",
  "lacteos-y-huevos": "UNIDAD",
  abarrotes: "PAQUETE",
};

/** Palabras del nombre que cambian la sugerencia de la categoría (más específicas, se revisan primero). */
const POR_NOMBRE: { patron: RegExp; unidad: UnidadVentaCodigo }[] = [
  { patron: /\bdocenas?\b/, unidad: "DOCENA" },
  { patron: /\b(culantro|perejil|hierbabuena|yerbabuena|huacatay|albahaca|apio|cebolla china|cebollita china|ruda|romero|oregano|orégano|menta|espinaca|acelga|rabanito|rabano|rábano)\b/, unidad: "MANOJO" },
  { patron: /\b(lechuga|coliflor|repollo|brocoli|brócoli|piña|sandia|sandía|melon|melón|papaya|choclo|huevos?|pan)\b/, unidad: "UNIDAD" },
  { patron: /\b(aceite|gaseosa|botella|agua|vinagre|salsa)\b/, unidad: "UNIDAD" },
  { patron: /\b(leche|yogur|yogurt|jugo)\b/, unidad: "LITRO" },
  { patron: /\b(arroz|azucar|azúcar|harina|sal|fideos?|lentejas?|frejol(es)?|garbanzos?|quinua|quinoa|avena|trigo)\b/, unidad: "KILOGRAMO" },
];

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Sugerencia según el nombre del producto y su categoría; `null` si no hay una razonable (se deja la elección). */
export function unidadSugerida(categoriaSlug: string | undefined, nombreProducto: string): UnidadVentaCodigo | null {
  const nombre = sinTildes(nombreProducto);
  if (nombre.trim()) {
    for (const { patron, unidad } of POR_NOMBRE) if (patron.test(nombre)) return unidad;
  }
  return (categoriaSlug && POR_CATEGORIA[categoriaSlug]) || null;
}
