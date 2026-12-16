"use client";

import Link from "next/link";
import { useState } from "react";
import { ComprarProducto } from "@/components/carrito/ComprarProducto";
import { CreditoFoto } from "@/components/catalogo/CreditoFoto";
import { ImagenProducto, MarcadorCategoria, RotuloIlustrativa, imagenEsIlustrativa } from "@/components/catalogo/TarjetaProducto";
import { claseBoton } from "@/components/comun";
import { IconoAlerta, IconoBolsa, IconoFlechaDerecha, IconoRecargar, IconoTienda } from "@/components/iconos";
import { TONOS } from "@/components/tienda/tonos";
import { detalleCatalogo } from "@/lib/api";
import { claveCategoria } from "@/lib/catalogo";
import { PrecioProducto } from "@/components/catalogo/PrecioProducto";
import { UNIDADES } from "@/lib/formato";
import { useCarga } from "@/lib/hooks";

const claseContenedor = "mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-4 sm:px-6 sm:pt-6";

/**
 * Detalle de un producto publicado (spec 004; spec 002 para la compra). Foto (o marcador con el tono de la categoría),
 * nombre, precio y unidad, puesto con acceso a sus demás productos, compra y descripción. Solo datos de la API: no muestra
 * cantidades: si no hay unidades disponibles (spec 004, E6-B) se indica «Agotado» y no se ofrece la compra.
 */
export function DetalleProducto({ id }: { id: string }) {
  const { datos: p, error, cargando, recargar } = useCarga(id, () => detalleCatalogo(id));
  const [elegida, setElegida] = useState(0);

  if (cargando) return <EsqueletoDetalle />;
  if (error || !p) {
    return (
      <main className={claseContenedor}>
        <div role="alert" className="mx-auto mt-6 flex max-w-lg flex-col items-center rounded-3xl bg-crema-100 px-6 py-12 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-red-700">
            <IconoAlerta className="h-7 w-7" />
          </span>
          <h1 className="mt-4 text-xl font-extrabold tracking-tight text-tinta">Producto no disponible</h1>
          <p className="mt-1.5 text-sm text-tinta-suave">{error ?? "No se encontró el producto."}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={recargar} className={`${claseBoton("secundario")} gap-1.5`}>
              <IconoRecargar className="h-4 w-4" />
              Reintentar
            </button>
            <Link href="/catalogo" className={claseBoton("primario")}>
              Volver al catálogo
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const img = p.imagenes[elegida] ?? p.imagenes[0];
  const clave = claveCategoria(p.categoria.slug, p.categoria.nombre);
  const tono = TONOS[clave];
  const unidad = UNIDADES[p.unidadVenta]?.nombre.toLowerCase() ?? p.unidadVenta.toLowerCase();

  return (
    <main className={claseContenedor}>
      <nav aria-label="Ruta de navegación" className="mb-4 text-sm text-tinta-suave sm:mb-6">
        <ol className="flex min-w-0 items-center gap-1.5">
          <li>
            <Link href="/catalogo" className="rounded font-medium text-marca-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600">
              Catálogo
            </Link>
          </li>
          <li aria-hidden="true">›</li>
          <li>
            <Link href={`/catalogo?categoriaId=${p.categoria.id}`} className="rounded font-medium text-marca-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600">
              {p.categoria.nombre}
            </Link>
          </li>
          <li aria-hidden="true">›</li>
          <li aria-current="page" className="min-w-0 truncate">
            {p.nombre}
          </li>
        </ol>
      </nav>

      <div className="grid gap-6 md:grid-cols-2 md:gap-10 lg:gap-14">
        <div className="min-w-0">
          <div className={`relative aspect-[4/3] overflow-hidden rounded-[2rem] shadow-tarjeta ring-1 ring-crema-200 sm:aspect-square ${tono.tinte}`}>
            {imagenEsIlustrativa(img) && <RotuloIlustrativa className="absolute bottom-3 left-3 z-10" />}
            <ImagenProducto
              url={img?.url}
              alt={img?.textoAlternativo ?? p.nombre}
              marcador={<MarcadorCategoria clave={clave} detalle texto="El puesto aún no publicó una foto" />}
            />
          </div>
          <CreditoFoto url={img?.url} />
          {p.imagenes.length > 1 && (
            <ul className="mt-3 flex justify-center gap-2">
              {p.imagenes.map((i, n) => (
                <li key={n}>
                  <button
                    type="button"
                    onClick={() => setElegida(n)}
                    aria-label={`Ver imagen ${n + 1}`}
                    aria-pressed={n === elegida}
                    className={`h-16 w-16 overflow-hidden rounded-2xl border-2 bg-crema-100 transition-[opacity,border-color] ${n === elegida ? "border-marca-500" : "border-transparent opacity-75 hover:opacity-100"}`}
                  >
                    <ImagenProducto url={i.url} alt={i.textoAlternativo ?? `${p.nombre} ${n + 1}`} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="min-w-0 md:pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/catalogo?categoriaId=${p.categoria.id}`}
              className="rounded-full bg-marca-100 px-3 py-1 text-xs font-bold text-marca-800 transition-colors hover:bg-marca-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600"
            >
              {p.categoria.nombre}
            </Link>
            {/* `disponible` llega de la API (hay unidades o no); nunca se muestran cantidades. */}
            {p.disponible === false ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-crema-200 px-3 py-1 text-xs font-bold text-tinta-media">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-tinta-suave" />
                Agotado
              </span>
            ) : p.disponible === true ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-marca-800 ring-1 ring-marca-200">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-marca-500" />
                Disponible
              </span>
            ) : null}
          </div>
          <h1 className="mt-3 text-balance text-[1.9rem] font-extrabold leading-[1.08] tracking-[-0.025em] text-tinta sm:text-[2.6rem]">{p.nombre}</h1>
          {p.presentacion && <p className="mt-1 text-tinta-media">Presentación: {p.presentacion}</p>}
          <PrecioProducto precio={p.precio} unidadVenta={p.unidadVenta} oferta={p.oferta} tamano="detalle" />

          <Link
            href={`/catalogo?puestoId=${p.puesto.id}`}
            className="group mt-4 flex items-center gap-3 rounded-2xl bg-white p-3 shadow-tarjeta ring-1 ring-crema-200 transition-[box-shadow,background-color] hover:bg-crema-50 hover:shadow-flotante focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-marca-50 text-marca-700 transition-colors group-hover:bg-marca-600 group-hover:text-white">
              <IconoTienda className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-tinta">{p.puesto.nombre}</span>
              <span className="block text-sm text-tinta-suave">Puesto {p.puesto.codigo}: ver sus productos</span>
            </span>
            <IconoFlechaDerecha className="h-4 w-4 shrink-0 text-tinta-suave transition-transform group-hover:translate-x-0.5 group-hover:text-marca-700 motion-reduce:transition-none" />
          </Link>

          <div className="mt-5">
            <ComprarProducto productoId={p.id} agotado={p.disponible === false} unidadVenta={p.unidadVenta} />
          </div>

          {/* Cómo funciona la compra en el mercado: recojo en el puesto y pago presencial (sin cobros en línea). */}
          <ul className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
            <li className="flex items-start gap-3 rounded-2xl bg-crema-50 p-3.5 ring-1 ring-crema-200">
              <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-marca-700 shadow-sm ring-1 ring-marca-100">
                <IconoTienda className="h-[1.1rem] w-[1.1rem]" />
              </span>
              <span><span className="block font-bold text-tinta">Recójalo en el puesto {p.puesto.codigo}</span><span className="text-tinta-suave">El puesto lo prepara y le avisa.</span></span>
            </li>
            <li className="flex items-start gap-3 rounded-2xl bg-crema-50 p-3.5 ring-1 ring-crema-200">
              <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-marca-700 shadow-sm ring-1 ring-marca-100">
                <IconoBolsa className="h-[1.1rem] w-[1.1rem]" />
              </span>
              <span><span className="block font-bold text-tinta">Pague al recoger</span><span className="text-tinta-suave">No se cobra nada en línea.</span></span>
            </li>
          </ul>

          <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 border-t border-crema-200 pt-5 text-sm">
            <dt className="text-tinta-suave">Categoría</dt>
            <dd className="font-medium text-tinta">{p.categoria.nombre}</dd>
            <dt className="text-tinta-suave">Se vende por</dt>
            <dd className="font-medium text-tinta">{unidad}</dd>
          </dl>
          {p.descripcion && (
            <div className="mt-5">
              <h2 className="mb-1 text-sm font-semibold text-tinta">Descripción</h2>
              <p className="whitespace-pre-line leading-relaxed text-tinta-media">{p.descripcion}</p>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

function EsqueletoDetalle() {
  return (
    <main className={claseContenedor}>
      <p role="status" className="sr-only">
        Cargando producto…
      </p>
      <div aria-hidden="true" className="animate-pulse">
        <div className="mb-6 h-4 w-48 rounded bg-crema-200" />
        <div className="grid gap-6 md:grid-cols-2 md:gap-10 lg:gap-14">
          <div className="aspect-[4/3] rounded-3xl bg-crema-100 sm:aspect-square" />
          <div className="space-y-4 md:pt-2">
            <div className="h-9 w-3/4 rounded-lg bg-crema-200" />
            <div className="h-8 w-1/3 rounded-lg bg-crema-200" />
            <div className="h-16 rounded-2xl bg-crema-100" />
            <div className="h-12 rounded-xl bg-crema-200" />
            <div className="h-24 rounded-2xl bg-crema-100" />
          </div>
        </div>
      </div>
    </main>
  );
}
