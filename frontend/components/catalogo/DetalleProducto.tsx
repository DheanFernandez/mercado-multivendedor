"use client";

import Link from "next/link";
import { useState } from "react";
import { ComprarProducto } from "@/components/carrito/ComprarProducto";
import { ImagenProducto } from "@/components/catalogo/TarjetaProducto";
import { claseBoton } from "@/components/comun";
import { IconoAlerta, IconoCategoria, IconoRecargar, IconoTienda } from "@/components/iconos";
import { TONOS } from "@/components/tienda/tonos";
import { detalleCatalogo } from "@/lib/api";
import { claveCategoria } from "@/lib/catalogo";
import { UNIDADES, precioTexto } from "@/lib/formato";
import { useCarga } from "@/lib/hooks";

const claseContenedor = "mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-4 sm:px-6 sm:pt-6";

/**
 * Detalle de un producto publicado (spec 004; spec 002 para la compra). Foto (o marcador con el tono de la categoría),
 * nombre, precio y unidad, puesto con acceso a sus demás productos, compra y descripción. Solo datos de la API: no muestra
 * disponibilidad porque el contrato público del catálogo no la expone (decisión D4 pendiente).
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
          <li aria-hidden="true">/</li>
          <li>
            <Link href={`/catalogo?categoriaId=${p.categoria.id}`} className="rounded font-medium text-marca-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600">
              {p.categoria.nombre}
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="min-w-0 truncate">
            {p.nombre}
          </li>
        </ol>
      </nav>

      <div className="grid gap-6 md:grid-cols-2 md:gap-10 lg:gap-14">
        <div className="min-w-0">
          <div className={`aspect-[4/3] overflow-hidden rounded-3xl sm:aspect-square ${tono.fondo}`}>
            <ImagenProducto
              url={img?.url}
              alt={img?.textoAlternativo ?? p.nombre}
              marcador={
                <span className="flex flex-col items-center gap-2">
                  <IconoCategoria clave={clave} className={`h-20 w-20 opacity-80 sm:h-24 sm:w-24 ${tono.icono}`} />
                  <span aria-hidden="true" className="text-sm font-medium text-tinta-suave">
                    El puesto aún no publicó una foto
                  </span>
                </span>
              }
            />
          </div>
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

        <div className="min-w-0 md:pt-2">
          <h1 className="text-balance text-[1.85rem] font-extrabold leading-tight tracking-tight text-tinta sm:text-4xl">{p.nombre}</h1>
          {p.presentacion && <p className="mt-1 text-tinta-media">Presentación: {p.presentacion}</p>}
          <p className="mt-4 text-3xl font-extrabold text-marca-700">
            {precioTexto(p.precio)} <span className="text-base font-medium text-tinta-suave">por {unidad}</span>
          </p>

          <Link
            href={`/catalogo?puestoId=${p.puesto.id}`}
            className="group mt-5 flex items-center gap-3 rounded-2xl bg-crema-100 p-3 transition-colors hover:bg-crema-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-marca-700">
              <IconoTienda className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-tinta">{p.puesto.nombre}</span>
              <span className="block text-sm text-tinta-suave">Puesto {p.puesto.codigo}: ver sus productos</span>
            </span>
          </Link>

          <div className="mt-6">
            <ComprarProducto productoId={p.id} />
          </div>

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
