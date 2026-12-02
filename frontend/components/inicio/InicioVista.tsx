"use client";

import type { ReactNode } from "react";
import { EsqueletoCatalogo } from "@/components/catalogo/EstadosCatalogo";
import { TarjetaProducto } from "@/components/catalogo/TarjetaProducto";
import { IconoCanasta, IconoRecargar } from "@/components/iconos";
import { AnuncioComoFunciona } from "@/components/tienda/AnuncioComoFunciona";
import { AvisoFlotanteCarrito, BotonAgregar, useAgregarAlCarrito } from "@/components/tienda/AgregarAlCarrito";
import { elegirMensajes } from "@/components/inicio/escenarios";
import { BannerPrincipal } from "@/components/tienda/BannerPrincipal";
import { BuscadorPrincipal, ChipsBeneficios, EncabezadoSeccion, PromoSecundaria, claseContenedor } from "@/components/tienda/Bloques";
import { CategoriasVisuales } from "@/components/tienda/CategoriasVisuales";
import { TarjetaPuesto } from "@/components/tienda/TarjetaPuesto";
import { buscarCatalogo, listarCategorias, puestosPublicos } from "@/lib/api";
import { useCarga } from "@/lib/hooks";
import type { Pagina, ProductoCatalogo } from "@/lib/tipos";

/**
 * Fila de productos del inicio (CA-UI-10): en móvil, una fila desplazable con «snap» (como una vitrina); desde `md`, una
 * cuadrícula de 3 columnas y de 4 en escritorio.
 */
export const claseGrillaInicio =
  "sin-barra -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-3 md:gap-4 md:overflow-visible md:px-0 md:pb-0 lg:grid-cols-4";
export const claseItemInicio = "w-[46%] min-w-0 max-w-[13rem] shrink-0 snap-start md:w-auto md:max-w-none";

const MENSAJES = elegirMensajes({ NODE_ENV: process.env.NODE_ENV, NEXT_PUBLIC_VISTA_PREVIA_FOTOS: process.env.NEXT_PUBLIC_VISTA_PREVIA_FOTOS });

/**
 * Inicio de la tienda (spec 004, E4; spec 007; CA-UI-04, CA-UI-05). Todo lo que se muestra sale de la API real: categorías,
 * novedades (`orden=recientes`), precios más bajos (`orden=precio_asc`), puestos públicos y sus recuentos. El carrusel
 * lleva mensajes editoriales con video o imagen: sin precios, porcentajes, fechas ni campañas inventadas.
 */
export function InicioVista() {
  const categorias = useCarga("inicio:categorias", listarCategorias);
  const novedades = useCarga("inicio:novedades", () => buscarCatalogo({ pagina: 1, limite: 8, orden: "recientes" }));
  const economicos = useCarga("inicio:economicos", () => buscarCatalogo({ pagina: 1, limite: 4, orden: "precio_asc" }));
  // Productos en oferta (precio rebajado, regalo o descuento en otro producto). Si no hay ninguno, el bloque no se muestra.
  const ofertas = useCarga("inicio:ofertas", () => buscarCatalogo({ pagina: 1, limite: 4, enOferta: true }).catch(() => null));
  const puestos = useCarga("inicio:puestos", puestosPublicos);
  const carrito = useAgregarAlCarrito();

  const tarjetas = (pagina: Pagina<ProductoCatalogo>) =>
    pagina.datos.map((p) => (
      <li key={p.id} className={claseItemInicio}>
        <TarjetaProducto producto={p} accion={<BotonAgregar producto={p} sesion={carrito.sesion} enviando={carrito.enviando} agregado={carrito.agregado} alAgregar={carrito.agregar} />} />
      </li>
    ));

  return (
    <main className="flex-1 bg-white font-sans text-tinta">
      {/* Hero en tarjeta: la fotografía del carrusel es el FONDO y el texto va encima, a la izquierda. */}
      <div className={`${claseContenedor} pt-4 sm:pt-6`}>
        <div className="relative isolate overflow-hidden rounded-[1.75rem] bg-tinta shadow-[0_24px_50px_-28px_rgb(6_32_20/0.65)] sm:rounded-[2rem]">
          <BannerPrincipal mensajes={MENSAJES} variante="fondo" />
          {/* La capa de texto deja pasar los clics y los gestos (pointer-events-none): solo el buscador los recibe. Abajo quedan el
              crédito de la imagen y los controles del carrusel. */}
          <div className="pointer-events-none relative z-10 px-5 pb-[6.75rem] pt-9 sm:px-[5.5rem] sm:pb-[4.75rem] sm:pt-12 lg:px-[6.5rem]">
            <div className="max-w-[36rem] min-w-0">
              <h1 className="text-balance text-[clamp(2.25rem,1.2rem+3.1vw,3.6rem)] font-extrabold leading-[1.04] tracking-[-0.035em] text-white [text-shadow:0_2px_24px_rgb(0_0_0/0.4)]">
                Del mercado a tu mesa
              </h1>
              <p className="mt-3 max-w-[30rem] text-[1.05rem] leading-snug text-white/95 [text-shadow:0_1px_14px_rgb(0_0_0/0.45)] sm:text-[1.2rem]">
                Compra productos frescos de comerciantes locales.
              </p>
              <BuscadorPrincipal className="pointer-events-auto mt-6 max-w-[34rem]" />
            </div>
            <ChipsBeneficios className="mt-6 max-w-2xl" />
          </div>
        </div>
      </div>

      <div className={`${claseContenedor} space-y-9 pb-16 pt-8 sm:space-y-12 sm:pt-10`}>
        <section aria-labelledby="titulo-categorias">
          <EncabezadoSeccion id="titulo-categorias" titulo="Categorías" enlace={{ href: "/catalogo", texto: "Ver todo" }} />
          <CategoriasVisuales etiqueta="Categorías del mercado" categorias={categorias} modo={{ tipo: "enlace" }} />
        </section>

        {ofertas.datos && ofertas.datos.datos.some((p) => p.oferta) && (
          <section aria-labelledby="ofertas-inicio" data-testid="ofertas-inicio">
            <EncabezadoSeccion id="ofertas-inicio" titulo="Ofertas del mercado" subtitulo="Precios rebajados, regalos y descuentos de los puestos" enlace={{ href: "/ofertas", texto: "Ver todas" }} />
            <ul className={claseGrillaInicio}>{tarjetas({ ...ofertas.datos, datos: ofertas.datos.datos.filter((p) => p.oferta) })}</ul>
          </section>
        )}

        <section aria-labelledby="novedades">
          <EncabezadoSeccion id="novedades" titulo="Novedades del mercado" subtitulo="Lo último que publicaron los puestos" enlace={{ href: "/catalogo", texto: "Ver todo" }} />
          <Productos carga={novedades} cantidad={4} vacio="Todavía no hay productos publicados.">
            {(p) => <ul className={claseGrillaInicio}>{tarjetas(p)}</ul>}
          </Productos>
        </section>

        <section aria-labelledby="economicos">
          <EncabezadoSeccion id="economicos" titulo="Precios más bajos" subtitulo="Ordenados de menor a mayor precio" enlace={{ href: "/catalogo?orden=precio_asc", texto: "Ver todos" }} />
          <Productos carga={economicos} cantidad={4} vacio="Todavía no hay productos publicados.">
            {(p) => <ul className={claseGrillaInicio}>{tarjetas(p)}</ul>}
          </Productos>
        </section>

        <section id="puestos" aria-labelledby="titulo-puestos" className="scroll-mt-24">
          <EncabezadoSeccion id="titulo-puestos" titulo="Compra por puesto" subtitulo="Cada puesto es de un comerciante distinto: compre a varios en un solo pedido" />
          <Puestos carga={puestos} />
        </section>

        <PromoSecundaria puestos={puestos.datos?.length} />
      </div>
      <AnuncioComoFunciona />
      <AvisoFlotanteCarrito aviso={carrito.aviso} alCerrar={carrito.cerrarAviso} />
    </main>
  );
}

interface Carga<T> {
  datos?: T;
  error?: string;
  recargar: () => void;
}

/** Sección de productos con sus estados: cargando, error (con «Reintentar») y vacía. */
export function Productos({ carga, cantidad, vacio, children }: { carga: Carga<Pagina<ProductoCatalogo>>; cantidad: number; vacio: string; children: (p: Pagina<ProductoCatalogo>) => ReactNode }) {
  if (carga.error) return <AvisoSeccion texto="No se pudieron cargar los productos." alReintentar={carga.recargar} />;
  if (!carga.datos) return <EsqueletoCatalogo cantidad={cantidad} />;
  if (carga.datos.datos.length === 0) return <AvisoSeccion texto={vacio} />;
  return <>{children(carga.datos)}</>;
}

export function AvisoSeccion({ texto, alReintentar }: { texto: string; alReintentar?: () => void }) {
  return (
    <div role={alReintentar ? "alert" : undefined} className="flex flex-wrap items-center gap-3 rounded-[1.75rem] bg-crema-100 px-5 py-6 text-sm text-tinta-suave">
      <IconoCanasta className="h-6 w-6 text-marca-600" />
      <span className="flex-1">{texto}</span>
      {alReintentar && (
        <button type="button" onClick={alReintentar} className="inline-flex items-center gap-1.5 rounded-xl bg-marca-600 px-4 py-2 font-bold text-white transition hover:bg-marca-700">
          <IconoRecargar className="h-4 w-4" />
          Reintentar
        </button>
      )}
    </div>
  );
}

function Puestos({ carga }: { carga: Carga<{ id: string; codigo: string; nombre: string }[]> }) {
  if (carga.error) return <AvisoSeccion texto="No se pudieron cargar los puestos." alReintentar={carga.recargar} />;
  if (!carga.datos)
    return (
      <div role="status" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <span className="sr-only">Cargando puestos…</span>
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} aria-hidden="true" className="h-[13rem] animate-pulse rounded-[1.5rem] bg-crema-100" />
        ))}
      </div>
    );
  if (carga.datos.length === 0) return <AvisoSeccion texto="Aún no hay puestos vendiendo en la plataforma." />;
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
      {carga.datos.map((p) => (
        <li key={p.id}>
          <TarjetaPuesto puesto={p} />
        </li>
      ))}
    </ul>
  );
}
