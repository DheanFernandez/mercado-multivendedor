import Link from "next/link";
import type { ReactNode } from "react";
import { IconoCategoria, IconoImagen, IconoTienda } from "@/components/iconos";
import { TONOS } from "@/components/tienda/tonos";
import { type ClaveCategoria, claveCategoria } from "@/lib/catalogo";
import { precioTexto, unidadCorta } from "@/lib/formato";
import type { ProductoCatalogo } from "@/lib/tipos";

/**
 * Imagen de producto o marcador «Sin imagen». La usan el catálogo, el detalle y el panel: su firma no cambia (spec 004,
 * CA-CAT-12). `marcador` (opcional, E4) reemplaza el contenido visual del marcador; el nombre accesible sigue siendo
 * «Sin imagen».
 */
export function ImagenProducto({ url, alt, className = "", marcador }: { url?: string | null; alt: string; className?: string; marcador?: ReactNode }) {
  if (url) {
    // Las URL provienen del almacenamiento configurado (dominio variable); se usa <img> para no depender de remotePatterns.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt={alt} loading="lazy" className={`h-full w-full object-cover ${className}`} />;
  }
  return marcador ? (
    <div role="img" aria-label="Sin imagen" className="flex h-full w-full items-center justify-center">
      {marcador}
    </div>
  ) : (
    <div role="img" aria-label="Sin imagen" className="flex h-full w-full flex-col items-center justify-center gap-1 bg-crema-200 text-xs text-tinta-suave">
      <IconoImagen className="h-7 w-7" />
      <span aria-hidden="true">Sin imagen</span>
    </div>
  );
}

/**
 * Fotografías de stock de demostración (spec 004, E3; spec 007, CA-UI-13): se sirven desde `/demo/productos/` y siempre
 * se rotulan «Foto ilustrativa» para no atribuirlas a un comerciante. Las fotos que sube un comerciante no llevan rótulo.
 */
export const esFotoIlustrativa = (url?: string | null) => !!url && new URL(url, "http://x").pathname.startsWith("/demo/productos/");

/**
 * Espacio de foto vacío: tinte suave de la categoría y su icono sobre un «plato» blanco. Es claramente un marcador, no
 * imita una fotografía. `detalle` lo agranda para la ficha del producto.
 */
export function MarcadorCategoria({ clave, detalle = false, texto }: { clave: ClaveCategoria | "todas"; detalle?: boolean; texto?: string }) {
  const tono = TONOS[clave];
  return (
    <span className={`flex h-full w-full flex-col items-center justify-center gap-3 ${tono.tinte}`}>
      <span
        className={`flex items-center justify-center rounded-full bg-white/85 shadow-[inset_0_1px_0_rgb(255_255_255/0.9),0_14px_32px_-16px_rgb(28_31_29/0.35)] transition-transform duration-300 ease-[var(--ease-salida)] group-hover/tarjeta:scale-[1.06] motion-reduce:transition-none motion-reduce:group-hover/tarjeta:scale-100 ${
          detalle ? "h-36 w-36 sm:h-44 sm:w-44" : "h-[4.25rem] w-[4.25rem] sm:h-20 sm:w-20"
        }`}
      >
        <IconoCategoria clave={clave} className={`${detalle ? "h-16 w-16 sm:h-20 sm:w-20" : "h-8 w-8 sm:h-10 sm:w-10"} ${tono.icono}`} />
      </span>
      {texto && (
        <span aria-hidden="true" className="px-4 text-center text-[0.82rem] font-medium text-tinta-media">
          {texto}
        </span>
      )}
    </span>
  );
}

export function RotuloIlustrativa({ className = "" }: { className?: string }) {
  return <span className={`rounded-md bg-black/55 px-1.5 py-0.5 text-[0.65rem] font-medium text-white ${className}`}>Foto ilustrativa</span>;
}

/**
 * Tarjeta de producto (spec 004, CA-CAT-04 y E4: CA-UI-05, CA-UI-06). Imagen con la categoría como insignia, nombre,
 * presentación o extracto, puesto, precio en soles y unidad tal como llegan de la API. No muestra disponibilidad,
 * descuentos ni valoraciones (A1, E1-A6). Todo el contenido enlaza al detalle; la acción (agregar o ingresar) va FUERA del
 * enlace, como botón verde de ancho completo al pie de la tarjeta (estilo de la referencia), para no anidar elementos
 * interactivos.
 */
export function TarjetaProducto({ producto: p, accion }: { producto: ProductoCatalogo; accion?: ReactNode }) {
  const img = p.imagenes[0];
  const extracto = p.presentacion ?? p.descripcion;
  const clave = claveCategoria(p.categoria.slug, p.categoria.nombre);
  const tono = TONOS[clave];
  return (
    <article className="group/tarjeta relative flex h-full flex-col rounded-[1.25rem] bg-crema-100 p-2 transition-[transform,box-shadow] duration-200 ease-[var(--ease-salida)] hover:-translate-y-0.5 hover:shadow-flotante sm:p-2.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0">
      <Link href={`/catalogo/${p.id}`} className="flex flex-1 flex-col rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-marca-600 focus-visible:ring-offset-2">
        <div className={`relative aspect-[4/3] overflow-hidden rounded-2xl ${tono.tinte}`}>
          <ImagenProducto
            url={img?.url}
            alt={img?.textoAlternativo ?? p.nombre}
            className="transition-transform duration-500 ease-[var(--ease-salida)] group-hover/tarjeta:scale-[1.04] motion-reduce:transition-none"
            marcador={<MarcadorCategoria clave={clave} />}
          />
          {esFotoIlustrativa(img?.url) && <RotuloIlustrativa className="absolute right-2 top-2" />}
          {p.disponible === false && (
            <span className="absolute inset-x-0 bottom-0 bg-tinta/75 py-1 text-center text-xs font-bold text-white">Agotado</span>
          )}
          <span className="absolute left-2 top-2 max-w-[calc(100%-1rem)] truncate rounded-lg bg-white/95 px-2 py-0.5 text-[0.72rem] font-semibold text-marca-800 shadow-sm">
            {p.categoria.nombre}
          </span>
        </div>
        {/* Jerarquía: nombre → detalle → puesto → precio. Alineado a la izquierda para recorrer la rejilla de un vistazo. */}
        <div className="flex flex-1 flex-col px-1.5 pb-0.5 pt-3 sm:px-2">
          <h3 className="line-clamp-2 text-[0.98rem] font-semibold leading-snug text-tinta sm:text-[1.05rem]">{p.nombre}</h3>
          {extracto && <p className="mt-0.5 line-clamp-1 max-w-full text-[0.8rem] text-tinta-suave">{extracto}</p>}
          <p className="mt-1.5 flex max-w-full items-center gap-1.5 text-xs text-tinta-suave">
            <IconoTienda className="h-3.5 w-3.5 shrink-0 text-marca-600" />
            <span className="truncate">
              Puesto {p.puesto.codigo} · {p.puesto.nombre}
            </span>
          </p>
          <p data-precio className="mt-auto flex flex-wrap items-baseline gap-x-1 pt-2.5">
            <span className="text-xl font-bold tabular-nums tracking-tight text-marca-700">{precioTexto(p.precio)}</span>
            <span className="text-xs font-medium text-tinta-suave">/ {unidadCorta(p.unidadVenta)}</span>
          </p>
        </div>
      </Link>
      {accion && <div className="pt-2 empty:hidden">{accion}</div>}
    </article>
  );
}
