"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { EsqueletoCatalogo } from "@/components/catalogo/EstadosCatalogo";
import { TarjetaProducto } from "@/components/catalogo/TarjetaProducto";
import { IconoCanasta, IconoCuadricula, IconoFlechaDerecha, IconoRecargar, IconoTienda } from "@/components/iconos";
import { AvisoFlotanteCarrito, BotonAgregar, useAgregarAlCarrito } from "@/components/tienda/AgregarAlCarrito";
import { BannerPrincipal, type FotoBanner, type MensajeBanner } from "@/components/tienda/BannerPrincipal";
import { BuscadorPrincipal, EncabezadoSeccion, FondoSuave, PromoSecundaria, claseContenedor } from "@/components/tienda/Bloques";
import { CategoriasVisuales } from "@/components/tienda/CategoriasVisuales";
import { buscarCatalogo, listarCategorias, puestosPublicos } from "@/lib/api";
import { claveCategoria } from "@/lib/catalogo";
import { useCarga } from "@/lib/hooks";
import type { Pagina, ProductoCatalogo } from "@/lib/tipos";

/**
 * Fila de productos del inicio (CA-UI-10): en móvil, una fila desplazable con «snap» (como una vitrina); desde `md`, una
 * cuadrícula de 3 columnas y de 4 en escritorio.
 */
export const claseGrillaInicio =
  "sin-barra -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-3 md:gap-4 md:overflow-visible md:px-0 md:pb-0 lg:grid-cols-4";
export const claseItemInicio = "w-[46%] min-w-0 max-w-[13rem] shrink-0 snap-start md:w-auto md:max-w-none";

/** Fotografías editoriales con licencia verificada (frontend/public/editorial/procedencia.json; spec 007, CA-UI-13). */
const FOTO_PAPAS: FotoBanner = {
  src: "/editorial/banner-papas.webp",
  alt: "Variedades de papas nativas sobre un tejido andino",
  credito: { autor: "Cathetovar", licencia: "CC BY 4.0", url: "https://commons.wikimedia.org/wiki/File:Types_of_Potatoes_in_Peru.jpg" },
};
const FOTO_ZANAHORIAS: FotoBanner = {
  src: "/editorial/hero-zanahorias.webp",
  alt: "Manojos de zanahorias en un puesto de mercado",
  credito: { autor: "domdomegg", licencia: "CC BY 4.0", url: "https://commons.wikimedia.org/wiki/File:Carrots_at_Ljubljana_Central_Market.JPG" },
};

/**
 * Inicio de la tienda (spec 004, E4; spec 007; CA-UI-04, CA-UI-05). Todo lo que se muestra sale de la API real: categorías,
 * novedades (`orden=recientes`), precios más bajos (`orden=precio_asc`), puestos públicos y sus recuentos. El carrusel
 * lleva mensajes editoriales: sin precios, porcentajes, fechas ni campañas inventadas.
 */
export function InicioVista() {
  const categorias = useCarga("inicio:categorias", listarCategorias);
  const novedades = useCarga("inicio:novedades", () => buscarCatalogo({ pagina: 1, limite: 8, orden: "recientes" }));
  const economicos = useCarga("inicio:economicos", () => buscarCatalogo({ pagina: 1, limite: 4, orden: "precio_asc" }));
  const puestos = useCarga("inicio:puestos", puestosPublicos);
  const carrito = useAgregarAlCarrito();

  const frutas = categorias.datos?.find((c) => claveCategoria(c.slug, c.nombre) === "frutas");
  const mensajes: MensajeBanner[] = [
    {
      etiqueta: "Del mercado a tu mesa",
      titulo: "Productos frescos del día",
      texto: "Frutas, verduras, carnes y más, directo de los puestos del mercado.",
      accion: { href: "/catalogo", texto: "Comprar ahora" },
      foto: FOTO_PAPAS,
    },
    {
      etiqueta: "Compra directo",
      titulo: "Compra directo de los puestos",
      texto: "Conoce cada puesto y arma un solo carrito con productos de varios de ellos.",
      accion: { href: "#puestos", texto: "Ver puestos" },
      foto: FOTO_ZANAHORIAS,
    },
    frutas
      ? { etiqueta: "Categorías", titulo: "Fruta fresca para tu semana", texto: "Elige por categoría y encuentra rápido lo que buscas.", accion: { href: `/catalogo?categoriaId=${frutas.id}`, texto: "Ver frutas" } }
      : { etiqueta: "Categorías", titulo: "Todo el mercado en un solo lugar", texto: "Elige por categoría y encuentra rápido lo que buscas.", accion: { href: "/catalogo", texto: "Explorar el catálogo" } },
  ];

  const tarjetas = (pagina: Pagina<ProductoCatalogo>) =>
    pagina.datos.map((p) => (
      <li key={p.id} className={claseItemInicio}>
        <TarjetaProducto producto={p} accion={<BotonAgregar producto={p} sesion={carrito.sesion} enviando={carrito.enviando} agregado={carrito.agregado} alAgregar={carrito.agregar} />} />
      </li>
    ));

  return (
    <main className="flex-1 bg-white font-sans text-tinta">
      <FondoSuave>
        <div className={`${claseContenedor} pb-6 pt-4 sm:pb-8 sm:pt-8`}>
          <div className="grid items-center gap-5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.25fr)] lg:gap-10">
            <div className="min-w-0">
              <h1 className="text-balance text-[2rem] font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-[2.6rem] xl:text-[3.1rem]">
                Compra productos frescos del mercado, en un solo lugar
              </h1>
              <p className="mt-2 max-w-lg text-[0.95rem] text-tinta-media sm:mt-3 sm:text-base">Encuentra frutas, verduras, carnes y más, directo de los puestos del mercado.</p>
              <BuscadorPrincipal className="mt-4 max-w-xl sm:mt-5" />
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Link
                  href="/catalogo"
                  className="inline-flex items-center gap-2 rounded-xl bg-marca-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition-[transform,background-color] duration-150 hover:bg-marca-700 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 focus-visible:ring-offset-2"
                >
                  <IconoCuadricula className="h-4 w-4" />
                  Ver catálogo
                </Link>
                <Link
                  href="/ofertas"
                  className="rounded-xl px-4 py-2.5 text-sm font-semibold text-marca-800 transition-colors hover:bg-white/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600"
                >
                  Ver ofertas
                </Link>
              </div>
              <ResumenMercado productos={novedades.datos?.total} puestos={puestos.datos?.length} categorias={categorias.datos?.length} />
            </div>
            <BannerPrincipal mensajes={mensajes} />
          </div>
        </div>
      </FondoSuave>

      <div className={`${claseContenedor} space-y-9 pb-16 pt-6 sm:space-y-12 sm:pt-8`}>
        <section aria-labelledby="titulo-categorias">
          <EncabezadoSeccion id="titulo-categorias" titulo="Categorías" enlace={{ href: "/catalogo", texto: "Ver todo" }} />
          <CategoriasVisuales etiqueta="Categorías del mercado" categorias={categorias} modo={{ tipo: "enlace" }} />
        </section>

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
          <EncabezadoSeccion id="titulo-puestos" titulo="Compra por puesto" subtitulo="Los puestos del mercado que venden en la plataforma" />
          <Puestos carga={puestos} />
        </section>

        <PromoSecundaria puestos={puestos.datos?.length} />
      </div>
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

/** Recuentos reales del mercado (CA-UI-05): mientras cargan, un esqueleto; nunca cifras inventadas. */
function ResumenMercado({ productos, puestos, categorias }: { productos?: number; puestos?: number; categorias?: number }) {
  const dato = (n: number | undefined, singular: string, plural: string) =>
    n === undefined ? (
      <li aria-hidden="true" className="h-4 w-24 animate-pulse rounded bg-white/60" />
    ) : (
      <li className="text-sm text-tinta-media">
        <span className="mr-1 font-bold text-tinta">{n}</span>
        {n === 1 ? singular : plural}
      </li>
    );
  return (
    <aside aria-label="El mercado hoy" className="mt-5 hidden lg:block">
      <ul className="flex flex-wrap items-center gap-x-5 gap-y-1">
        {dato(productos, "producto publicado", "productos publicados")}
        {dato(puestos, "puesto vendiendo", "puestos vendiendo")}
        {dato(categorias, "categoría", "categorías")}
      </ul>
    </aside>
  );
}

function Puestos({ carga }: { carga: Carga<{ id: string; codigo: string; nombre: string }[]> }) {
  if (carga.error) return <AvisoSeccion texto="No se pudieron cargar los puestos." alReintentar={carga.recargar} />;
  if (!carga.datos)
    return (
      <div role="status" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <span className="sr-only">Cargando puestos…</span>
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} aria-hidden="true" className="h-[5.5rem] animate-pulse rounded-[1.75rem] bg-crema-100" />
        ))}
      </div>
    );
  if (carga.datos.length === 0) return <AvisoSeccion texto="Aún no hay puestos vendiendo en la plataforma." />;
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
      {carga.datos.map((p) => (
        <li key={p.id}>
          <Link
            href={`/catalogo?puestoId=${p.id}`}
            className="group flex items-center gap-4 rounded-[1.75rem] bg-crema-100 p-4 transition hover:-translate-y-0.5 hover:shadow-flotante focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
          >
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white text-marca-700 transition group-hover:bg-marca-600 group-hover:text-white">
              <IconoTienda className="h-7 w-7" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-medium text-tinta-suave">Puesto {p.codigo}</span>
              <span className="block truncate font-extrabold text-tinta">{p.nombre}</span>
              <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-bold text-marca-700">
                Ver productos
                <IconoFlechaDerecha className="h-3.5 w-3.5" />
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
