import Image from "next/image";
import type { ClaveCategoria } from "@/lib/catalogo";

/**
 * Foto de portada de cada tipo de categoría (frontend/public/categorias, con su procedencia.json). Ilustran la categoría; no
 * son fotos de productos ni de puestos. Los tipos sin foto propia usan la de su familia: hortalizas → verduras, huevos →
 * lácteos, panadería y «otra» → la cesta de «Todos». Es decorativa (`alt=""`): el nombre de la categoría va siempre como texto.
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

export function FotoCategoria({ clave, sizes = "96px", className = "" }: { clave: ClaveCategoria | "todas"; sizes?: string; className?: string }) {
  return <Image src={fotoDeCategoria(clave)} alt="" width={384} height={384} sizes={sizes} draggable={false} className={`h-full w-full object-cover ${className}`} />;
}
