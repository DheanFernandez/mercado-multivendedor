import { IconoCanasta, IconoCategoria } from "@/components/iconos";
import { FotoLocalCategoria } from "@/components/tienda/FotoLocalCategoria";
import { TONOS } from "@/components/tienda/tonos";
import type { ClaveCategoria } from "@/lib/catalogo";

/**
 * Imagen de cada categoría en los círculos de «Categorías»: su icono de línea sobre un fondo suave del tono de la categoría
 * (`TONOS`). Es lo que ve producción, que NO lleva fotografías de categoría: sus derechos de publicación están sin confirmar y
 * `public/categorias/` no se versiona (solo su procedencia.json). Es decorativa (`aria-hidden`): el nombre de la categoría va
 * siempre como texto.
 * En desarrollo, y solo si la carpeta local tiene las fotos, se superponen al icono (`NEXT_PUBLIC_FOTOS_CATEGORIA_LOCALES=0` las apaga).
 */
export function usarFotosLocales(entorno: { NODE_ENV?: string; NEXT_PUBLIC_FOTOS_CATEGORIA_LOCALES?: string }): boolean {
  return entorno.NODE_ENV === "development" && entorno.NEXT_PUBLIC_FOTOS_CATEGORIA_LOCALES !== "0";
}

export function FotoCategoria({ clave, sizes = "96px", className = "" }: { clave: ClaveCategoria | "todas"; sizes?: string; className?: string }) {
  const todas = clave === "todas";
  const tono = TONOS[clave];
  const fotosLocales = usarFotosLocales({ NODE_ENV: process.env.NODE_ENV, NEXT_PUBLIC_FOTOS_CATEGORIA_LOCALES: process.env.NEXT_PUBLIC_FOTOS_CATEGORIA_LOCALES });
  const icono = `relative h-[54%] w-[54%] ${todas ? "text-marca-700" : tono.icono}`;
  return (
    <span className={`relative flex h-full w-full items-center justify-center ${todas ? "bg-marca-100" : tono.tinte} ${className}`}>
      <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-br from-white/70 via-white/10 to-black/[0.05]" />
      {todas ? <IconoCanasta className={icono} /> : <IconoCategoria clave={clave} className={icono} />}
      {fotosLocales && <FotoLocalCategoria clave={clave} sizes={sizes} />}
    </span>
  );
}
