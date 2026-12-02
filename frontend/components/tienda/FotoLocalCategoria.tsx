"use client";

import Image from "next/image";
import { useState } from "react";
import type { ClaveCategoria } from "@/lib/catalogo";

/**
 * Foto de portada de una categoría, SOLO para el desarrollo local (frontend/public/categorias, carpeta ignorada por Git: sus
 * derechos de publicación están sin confirmar, ver su procedencia.json). `FotoCategoria` la monta únicamente cuando
 * `usarFotosLocales` lo permite, nunca en producción. Si el archivo no existe en este equipo, la foto se retira sola y queda el
 * icono que dibuja `FotoCategoria` debajo: nunca se ve una imagen rota.
 * Los tipos sin foto propia usan la de su familia: hortalizas → verduras, huevos → lácteos, panadería y «otra» → la cesta de «Todos».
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

export const fotoLocalDeCategoria = (clave: ClaveCategoria | "todas") => `/categorias/${ARCHIVO[clave]}.webp`;

export function FotoLocalCategoria({ clave, sizes }: { clave: ClaveCategoria | "todas"; sizes: string }) {
  const [ausente, setAusente] = useState(false);
  if (ausente) return null;
  return <Image src={fotoLocalDeCategoria(clave)} alt="" fill sizes={sizes} draggable={false} onError={() => setAusente(true)} className="object-cover" />;
}
