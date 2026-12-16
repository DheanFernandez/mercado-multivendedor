"use client";

import { IconoCanasta } from "@/components/iconos";
import { detalleCatalogo } from "@/lib/api";
import { useCarga } from "@/lib/hooks";

/**
 * Miniatura de un producto para listas (carrito, checkout). Reutiliza el detalle PÚBLICO del catálogo, que ya trae las
 * imágenes, sin cambiar el contrato del carrito. Mientras carga, o si el producto no tiene foto o ya no se publica, muestra
 * el icono de canasta. Es decorativa: el nombre del producto siempre aparece como texto al lado.
 */
export function MiniaturaProducto({ productoId, className = "h-14 w-14 sm:h-20 sm:w-20" }: { productoId: string; className?: string }) {
  const carga = useCarga(`miniatura|${productoId}`, () => detalleCatalogo(productoId));
  const url = carga.datos?.imagenes[0]?.url;
  return (
    <div aria-hidden="true" className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-crema-100 text-marca-700 ${className}`}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" />
      ) : (
        <IconoCanasta className="h-6 w-6 sm:h-8 sm:w-8" />
      )}
    </div>
  );
}
