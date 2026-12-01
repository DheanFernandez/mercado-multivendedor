import Form from "next/form";
import Link from "next/link";
import type { ReactNode } from "react";
import { IconoLupa } from "@/components/iconos";

/** Bloques visuales reutilizables de la tienda (spec 004, E4; CA-UI-04, CA-UI-08). Solo presentación. */

/**
 * Fondo superior menta (estilo de la referencia): degradado verde suave con esquinas inferiores muy redondeadas y dos
 * halos difusos. Decorativo.
 */
export function FondoSuave({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`relative isolate overflow-hidden rounded-b-[2.5rem] bg-[linear-gradient(180deg,var(--color-marca-200)_0%,var(--color-marca-100)_70%,var(--color-marca-50)_100%)] ${className}`}>
      <div aria-hidden="true" className="pointer-events-none absolute -left-24 -top-24 -z-10 h-80 w-80 rounded-full bg-white/50 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-20 top-10 -z-10 h-72 w-72 rounded-full bg-marca-300/40 blur-3xl" />
      {children}
    </div>
  );
}

export const claseContenedor = "mx-auto w-full max-w-7xl px-4 sm:px-6";

export function EncabezadoSeccion({ id, titulo, subtitulo, enlace }: { id?: string; titulo: string; subtitulo?: string; enlace?: { href: string; texto: string } }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4 sm:mb-5">
      <div className="min-w-0">
        <h2 id={id} className="text-[1.35rem] font-extrabold leading-tight tracking-[-0.015em] text-tinta sm:text-[1.6rem]">
          {titulo}
        </h2>
        {subtitulo && <p className="mt-0.5 text-sm text-tinta-suave">{subtitulo}</p>}
      </div>
      {enlace && (
        <Link href={enlace.href} className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-sm font-semibold text-marca-700 transition hover:text-marca-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600">
          {enlace.texto}
        </Link>
      )}
    </div>
  );
}

export const claseCampoBusqueda =
  "h-12 w-full rounded-2xl border border-transparent bg-white pl-12 pr-28 text-[0.95rem] text-tinta shadow-[0_2px_10px_-4px_rgb(28_31_29/0.18)] transition placeholder:text-tinta-suave hover:border-marca-200 focus:border-marca-500 focus:outline-none focus:ring-4 focus:ring-marca-500/20 sm:h-14";
export const claseBotonBusqueda =
  "absolute right-1.5 top-1/2 -translate-y-1/2 rounded-xl bg-marca-600 px-4 py-2 text-sm font-bold text-white sm:right-2 sm:px-5 sm:py-2.5 transition hover:bg-marca-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 focus-visible:ring-offset-2";

/**
 * Buscador principal: `GET /catalogo?q=…` con `next/form` (navegación en el cliente y, sin JavaScript, un formulario normal).
 */
export function BuscadorPrincipal({ id = "buscador-principal", className = "" }: { id?: string; className?: string }) {
  return (
    <Form action="/catalogo" role="search" className={`relative ${className}`}>
      <label htmlFor={id} className="sr-only">
        Buscar productos
      </label>
      <IconoLupa className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-tinta-suave" />
      <input id={id} name="q" type="search" maxLength={100} autoComplete="off" placeholder="Busca papa, tomate, limón, queso…" className={claseCampoBusqueda} />
      <button type="submit" className={claseBotonBusqueda}>
        Buscar
      </button>
    </Form>
  );
}

/**
 * Franja promocional secundaria (CA-UI-04 g): mensaje editorial sobre la compra multivendedor (RF20). El sello muestra el
 * número REAL de puestos; si no se conoce, no se muestra (CA-UI-05).
 */
export function PromoSecundaria({ puestos }: { puestos?: number }) {
  return (
    <section aria-labelledby="promo-secundaria" className="rounded-3xl bg-marca-50 px-5 py-6 ring-1 ring-marca-100 sm:px-8 sm:py-7">
      <div className="flex items-center gap-5">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-marca-700">Compra multivendedor</p>
          <h2 id="promo-secundaria" className="mt-1 text-[1.35rem] font-extrabold leading-tight tracking-[-0.015em] text-tinta sm:text-[1.6rem]">
            Un solo carrito, varios puestos
          </h2>
          <p className="mt-1 max-w-md text-sm text-tinta-media">Agrega productos de distintos puestos y revisa el subtotal de cada uno antes de comprar.</p>
          <Link
            href="/catalogo"
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-marca-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition-[transform,background-color] duration-150 hover:bg-marca-700 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 focus-visible:ring-offset-2"
          >
            Empezar a comprar
          </Link>
        </div>
        {puestos !== undefined && puestos > 0 && (
          <div className="flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-3xl bg-white text-marca-800 shadow-tarjeta sm:h-28 sm:w-28">
            <span className="text-3xl font-extrabold leading-none tabular-nums sm:text-4xl">{puestos}</span>
            <span className="mt-1 text-xs font-semibold text-tinta-media">{puestos === 1 ? "puesto" : "puestos"}</span>
          </div>
        )}
      </div>
    </section>
  );
}
