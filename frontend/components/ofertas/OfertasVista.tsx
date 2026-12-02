"use client";

import Link from "next/link";
import { TarjetaProducto } from "@/components/catalogo/TarjetaProducto";
import { IconoCuadricula, IconoEtiqueta, IconoFlechaDerecha, IconoTienda } from "@/components/iconos";
import { Productos } from "@/components/inicio/InicioVista";
import { AvisoFlotanteCarrito, BotonAgregar, useAgregarAlCarrito } from "@/components/tienda/AgregarAlCarrito";
import { EncabezadoSeccion, FondoSuave, claseContenedor } from "@/components/tienda/Bloques";
import { buscarCatalogo } from "@/lib/api";
import { useCarga } from "@/lib/hooks";

/** Caminos reales para comprar mientras no hay promociones: todos llevan a páginas que ya existen. */
const ALTERNATIVAS = [
  { href: "/catalogo?orden=precio_asc", icono: IconoEtiqueta, titulo: "Precios más bajos", texto: "Del más económico al más caro" },
  { href: "/#puestos", icono: IconoTienda, titulo: "Compra por puesto", texto: "Elige a qué comerciante comprarle" },
  { href: "/catalogo", icono: IconoCuadricula, titulo: "Todo el catálogo", texto: "Frutas, verduras, carnes y más" },
];

/**
 * Ofertas (spec 004, E4; CA-UI-08). El backend aún no tiene un modelo de promociones (ni precio anterior, ni porcentaje, ni
 * vigencia): la página lo dice con claridad y, mientras tanto, muestra los precios más bajos REALES (`orden=precio_asc`).
 */
export function OfertasVista() {
  const economicos = useCarga("ofertas:economicos", () => buscarCatalogo({ pagina: 1, limite: 8, orden: "precio_asc" }));
  const ofertas = useCarga("ofertas:vigentes", () => buscarCatalogo({ pagina: 1, limite: 24, enOferta: true }).catch(() => null));
  const enOferta = (ofertas.datos?.datos ?? []).filter((p) => p.oferta);
  const carrito = useAgregarAlCarrito();

  return (
    <main className="flex-1 bg-white font-sans text-tinta">
      <FondoSuave>
        <div className={`${claseContenedor} pb-8 pt-6 sm:pb-10 sm:pt-12`}>
          <p className="text-sm font-semibold text-marca-700">Ofertas</p>
          <h1 className="mt-2 text-[2rem] font-extrabold leading-[1.08] tracking-[-0.025em] sm:text-5xl">Ofertas del mercado</h1>
          <p className="mt-3 max-w-2xl text-base text-tinta-suave sm:text-lg">{ofertas.datos && enOferta.length > 0 ? "Precios rebajados, regalos por tu compra y descuentos que publican los puestos del mercado." : "Aquí verás las promociones que publiquen los puestos del mercado."}</p>
        </div>
      </FondoSuave>

      <div className={`${claseContenedor} space-y-10 pb-16 sm:space-y-14`}>
        {enOferta.length > 0 && (
          <section aria-labelledby="titulo-ofertas" data-testid="ofertas-vigentes" className="pt-8 sm:pt-10">
            <EncabezadoSeccion id="titulo-ofertas" titulo="Productos en oferta" subtitulo={`${enOferta.length} ${enOferta.length === 1 ? "producto" : "productos"} con promoción hoy`} />
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4">
              {enOferta.map((x) => (
                <li key={x.id} className="min-w-0">
                  <TarjetaProducto producto={x} accion={<BotonAgregar producto={x} sesion={carrito.sesion} enviando={carrito.enviando} agregado={carrito.agregado} alAgregar={carrito.agregar} />} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {ofertas.datos !== undefined && enOferta.length === 0 && (
        <section aria-labelledby="sin-ofertas" className="relative isolate overflow-hidden rounded-[2rem] bg-white px-6 py-8 shadow-tarjeta ring-1 ring-marca-100 sm:px-10 sm:py-10">
          <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-16 -z-10 h-56 w-56 rounded-full bg-marca-100 blur-2xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 left-10 -z-10 h-44 w-44 rounded-full bg-marca-50 blur-2xl" />
          <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:gap-7">
            <span className="relative flex h-[4.5rem] w-[4.5rem] shrink-0 items-center justify-center rounded-3xl bg-marca-50 text-marca-700 ring-1 ring-marca-100">
              <IconoEtiqueta className="h-9 w-9" />
              <span aria-hidden="true" className="absolute -right-1.5 -top-1.5 h-4 w-4 rounded-full bg-marca-500 ring-4 ring-white" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="sin-ofertas" className="text-balance text-[1.4rem] font-extrabold leading-tight tracking-tight sm:text-[1.75rem]">
                Aún no hay ofertas publicadas
              </h2>
              <p className="mt-2 max-w-2xl text-[0.95rem] leading-relaxed text-tinta-media sm:text-base">
                Cuando los puestos del mercado publiquen promociones, las verás aquí. Mientras tanto, revisa los precios más bajos del catálogo.
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <a href="#precios-bajos" className="inline-flex items-center rounded-xl bg-marca-700 px-5 py-3 text-sm font-bold text-white shadow-sm transition-[transform,background-color] duration-150 hover:bg-marca-800 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-700 focus-visible:ring-offset-2 motion-reduce:active:scale-100">
                  Ver precios más bajos
                </a>
                <Link href="/catalogo" className="inline-flex items-center gap-1.5 rounded-xl border-2 border-marca-600 bg-white px-5 py-2.5 text-sm font-bold text-marca-800 transition-[transform,background-color] duration-150 hover:bg-marca-50 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 focus-visible:ring-offset-2 motion-reduce:active:scale-100">
                  Ir al catálogo
                  <IconoFlechaDerecha className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        </section>
        )}

        <nav aria-label="Otras formas de comprar" className="-mt-4 sm:-mt-6">
          <ul className="grid gap-3 sm:grid-cols-3">
            {ALTERNATIVAS.map(({ href, icono: Icono, titulo, texto }) => (
              <li key={titulo}>
                <Link
                  href={href}
                  className="group flex h-full items-center gap-3 rounded-2xl bg-crema-100 p-4 transition-[background-color,box-shadow] hover:bg-white hover:shadow-tarjeta hover:ring-1 hover:ring-marca-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600"
                >
                  <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-marca-700 shadow-sm transition-colors group-hover:bg-marca-600 group-hover:text-white">
                    <Icono className="h-5 w-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-bold text-tinta">{titulo}</span>
                    <span className="block text-sm text-tinta-suave">{texto}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <section id="precios-bajos" aria-labelledby="titulo-precios" className="scroll-mt-24">
          <EncabezadoSeccion id="titulo-precios" titulo="Precios más bajos" subtitulo="Ordenados de menor a mayor precio" enlace={{ href: "/catalogo?orden=precio_asc", texto: "Ver todos" }} />
          <Productos carga={economicos} cantidad={8} vacio="Todavía no hay productos publicados.">
            {(p) => (
              <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4">
                {p.datos.map((x) => (
                  <li key={x.id} className="min-w-0">
                    <TarjetaProducto producto={x} accion={<BotonAgregar producto={x} sesion={carrito.sesion} enviando={carrito.enviando} agregado={carrito.agregado} alAgregar={carrito.agregar} />} />
                  </li>
                ))}
              </ul>
            )}
          </Productos>
        </section>
      </div>
      <AvisoFlotanteCarrito aviso={carrito.aviso} alCerrar={carrito.cerrarAviso} />
    </main>
  );
}
