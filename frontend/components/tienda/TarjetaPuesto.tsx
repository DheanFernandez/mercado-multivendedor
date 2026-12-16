"use client";

import Link from "next/link";
import { IconoFlechaDerecha, IconoTienda } from "@/components/iconos";
import { buscarCatalogo } from "@/lib/api";
import { useCarga } from "@/lib/hooks";

/**
 * Puesto del mercado (inicio, «Compra por puesto»). Todo sale de la API: el número de productos publicados (`total` del
 * catálogo filtrado por el puesto) y hasta tres de sus fotos. Si el puesto aún no tiene fotos, el recuadro muestra el
 * icono de tienda; si la consulta falla, la tarjeta sigue siendo un enlace válido al catálogo del puesto (sin cifras).
 * Las fotos son decorativas: los nombres de los productos están en el catálogo, no se repiten aquí.
 */
export function TarjetaPuesto({ puesto }: { puesto: { id: string; codigo: string; nombre: string } }) {
  const muestra = useCarga(`puesto-muestra:${puesto.id}`, () => buscarCatalogo({ puestoId: puesto.id, pagina: 1, limite: 3, orden: "recientes" }));
  const fotos = (muestra.datos?.datos ?? []).map((p) => p.imagenes[0]?.url).filter((u): u is string => !!u);
  const total = muestra.datos?.total;
  return (
    <Link
      href={`/catalogo?puestoId=${puesto.id}`}
      className="group flex h-full flex-col overflow-hidden rounded-[1.5rem] bg-white shadow-tarjeta ring-1 ring-crema-200 transition-[transform,box-shadow] duration-200 ease-[var(--ease-salida)] hover:-translate-y-0.5 hover:shadow-flotante hover:ring-marca-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      <span aria-hidden="true" className="relative block h-24 overflow-hidden bg-marca-50 sm:h-28">
        {fotos.length > 0 ? (
          <span className="grid h-full grid-rows-[minmax(0,1fr)] gap-0.5" style={{ gridTemplateColumns: `repeat(${fotos.length}, minmax(0, 1fr))` }}>
            {fotos.map((u, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={u} alt="" loading="lazy" className="h-full min-h-0 w-full object-cover transition-transform duration-500 ease-[var(--ease-salida)] group-hover:scale-[1.04] motion-reduce:transition-none" />
            ))}
          </span>
        ) : (
          <span className="flex h-full items-center justify-center text-marca-300">
            <IconoTienda className="h-10 w-10" />
          </span>
        )}
        <span className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-black/15 to-transparent" />
      </span>
      <span className="flex flex-1 items-center gap-3 px-4 pb-2 pt-3.5">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-marca-50 text-marca-700 ring-1 ring-marca-100 transition-colors group-hover:bg-marca-600 group-hover:text-white">
          <IconoTienda className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-medium text-tinta-suave">Puesto {puesto.codigo}</span>
          <span className="line-clamp-2 block font-extrabold leading-snug text-tinta">{puesto.nombre}</span>
        </span>
      </span>
      <span className="flex items-center justify-between gap-2 px-4 pb-3.5 text-xs">
        <span className="font-medium text-tinta-media">{total === undefined ? " " : `${total} ${total === 1 ? "producto" : "productos"}`}</span>
        <span className="inline-flex items-center gap-1 font-bold text-marca-700">
          Ver productos
          <IconoFlechaDerecha className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
        </span>
      </span>
    </Link>
  );
}
