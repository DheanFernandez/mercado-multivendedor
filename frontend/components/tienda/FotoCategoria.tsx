"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { IconoCanasta, IconoCategoria } from "@/components/iconos";
import { fotoDeCategoria } from "@/components/tienda/fotosCategoria";
import { TONOS } from "@/components/tienda/tonos";
import type { ClaveCategoria } from "@/lib/catalogo";

/**
 * Imagen de cada categoría en los círculos de «Categorías». Muestra la ilustración de la categoría (public/categorias) y,
 * mientras carga o si no llega, su icono de línea sobre un fondo suave del tono de la categoría (`TONOS`): nunca se ve una
 * imagen rota. Es decorativa (`alt=""`): el nombre de la categoría va siempre como texto.
 */
export function FotoCategoria({ clave, sizes = "96px", className = "" }: { clave: ClaveCategoria | "todas"; sizes?: string; className?: string }) {
  const [estado, setEstado] = useState<"cargando" | "lista" | "error">("cargando");
  const imagen = useRef<HTMLImageElement>(null);
  const todas = clave === "todas";
  const tono = TONOS[clave];
  const lista = estado === "lista";

  // Una imagen en caché puede terminar de cargar antes de que React la hidrate y entonces `onLoad` no se dispara.
  useEffect(() => {
    if (imagen.current?.complete && imagen.current.naturalWidth > 0) setEstado("lista");
  }, []);

  return (
    <span className={`relative flex h-full w-full items-center justify-center ${lista ? "bg-white" : todas ? "bg-marca-100" : tono.tinte} ${className}`}>
      {!lista && (
        <>
          <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-br from-white/70 via-white/10 to-black/[0.05]" />
          {todas ? <IconoCanasta className={`relative h-[54%] w-[54%] text-marca-700`} /> : <IconoCategoria clave={clave} className={`relative h-[54%] w-[54%] ${tono.icono}`} />}
        </>
      )}
      {estado !== "error" && (
        <Image
          ref={imagen}
          src={fotoDeCategoria(clave)}
          alt=""
          fill
          sizes={sizes}
          draggable={false}
          onLoad={() => setEstado("lista")}
          onError={() => setEstado("error")}
          // La ilustración trae un borde irregular de pocos píxeles: se amplía un poco para que el círculo lo recorte.
          className={`scale-[1.08] object-cover transition-opacity duration-300 ${lista ? "opacity-100" : "opacity-0"}`}
        />
      )}
    </span>
  );
}
