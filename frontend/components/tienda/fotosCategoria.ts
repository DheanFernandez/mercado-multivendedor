import type { ClaveCategoria } from "@/lib/catalogo";

/**
 * Imagen de portada de cada tipo de categoría (frontend/public/categorias, con su procedencia.json). Son ilustraciones que
 * aportó el responsable del proyecto: ilustran la categoría, no son fotos de productos ni de puestos. Los tipos sin imagen
 * propia usan la de su familia: hortalizas → verduras, huevos → lácteos, panadería y «otra» → la cesta de «Todos».
 */
const ARCHIVO: Record<ClaveCategoria | "todas", string> = {
  todas: "todas",
  abarrotes: "abarrotes",
  carnes: "carnes",
  frutas: "frutas",
  lacteos: "lacteos",
  granos: "granos",
  pescados: "pescados",
  tuberculos: "tuberculos",
  verduras: "verduras",
  hortalizas: "verduras",
  huevos: "lacteos",
  panaderia: "todas",
  otra: "todas",
};

export const fotoDeCategoria = (clave: ClaveCategoria | "todas") => `/categorias/${ARCHIVO[clave]}.webp`;
