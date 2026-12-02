import Form from "next/form";
import Link from "next/link";
import type { ReactNode } from "react";
import { type ComponentType } from "react";
import { IconoCaja, IconoEscudo, IconoLupa, IconoTienda } from "@/components/iconos";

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
  "h-12 w-full text-ellipsis rounded-2xl border border-transparent bg-white pl-12 pr-28 text-[0.95rem] text-tinta shadow-[0_2px_10px_-4px_rgb(28_31_29/0.18)] transition placeholder:text-tinta-suave hover:border-marca-200 focus:border-marca-500 focus:outline-none focus:ring-4 focus:ring-marca-500/20 sm:h-14";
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
      <input id={id} name="q" type="search" maxLength={100} autoComplete="off" placeholder="Busca papa, tomate, limón, palta…" className={claseCampoBusqueda} />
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
    <section
      aria-labelledby="promo-secundaria"
      className="relative isolate overflow-hidden rounded-[2rem] bg-[linear-gradient(120deg,var(--color-marca-800)_0%,var(--color-marca-700)_100%)] px-6 py-8 text-white shadow-flotante sm:px-10 sm:py-10"
    >
      <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 -z-10 h-72 w-72 rounded-full bg-marca-500/30 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 left-1/3 -z-10 h-64 w-64 rounded-full bg-white/10 blur-3xl" />
      <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:gap-8">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-marca-200">Compra multivendedor</p>
          <h2 id="promo-secundaria" className="mt-1 text-balance text-[1.5rem] font-extrabold leading-tight tracking-[-0.015em] sm:text-[2rem]">
            Un solo carrito, varios puestos
          </h2>
          <p className="mt-2 max-w-md text-[0.95rem] text-white/85">Agrega productos de distintos puestos y revisa el subtotal de cada uno antes de comprar.</p>
          <Link
            href="/catalogo"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-marca-800 shadow-sm transition-[transform,background-color] duration-150 hover:bg-marca-50 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-marca-800 motion-reduce:active:scale-100"
          >
            Empezar a comprar
          </Link>
        </div>
        {puestos !== undefined && puestos > 0 && (
          <div className="flex h-24 w-full shrink-0 items-center justify-center gap-3 rounded-3xl bg-white/12 px-5 ring-1 ring-white/25 backdrop-blur-sm sm:h-32 sm:w-36 sm:flex-col sm:gap-0">
            <span className="text-4xl font-extrabold leading-none tabular-nums sm:text-5xl">{puestos}</span>
            <span className="text-sm font-semibold text-marca-100 sm:mt-1.5">{puestos === 1 ? "puesto" : "puestos"}</span>
          </div>
        )}
      </div>
    </section>
  );
}

type IconoDe = ComponentType<{ className?: string }>;

const BENEFICIOS: { icono: IconoDe; titulo: string; texto: string }[] = [
  { icono: IconoTienda, titulo: "Comercio local", texto: "Apoya a nuestros comerciantes" },
  { icono: IconoEscudo, titulo: "Compra segura", texto: "Pagas al recoger, sin cobros en línea" },
  { icono: IconoCaja, titulo: "Recojo en el puesto", texto: "Cada puesto prepara tu pedido" },
];

/**
 * Beneficios en formato de «chips» compactos, bajo los botones del hero. Solo dicen lo que la plataforma hace hoy: el pedido
 * se recoge y se paga en el puesto (RC17: sin reparto a domicilio ni cobros en línea). El texto breve va en `title` (ayuda al
 * pasar el cursor) y como texto para lectores de pantalla; a la vista solo el título, para no ocupar espacio.
 */
export function ChipsBeneficios({ className = "" }: { className?: string }) {
  return (
    <section aria-label="Por qué comprar aquí" className={className}>
      <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 lg:gap-x-0">
        {BENEFICIOS.map(({ icono: Icono, titulo, texto }) => (
          <li key={titulo} title={texto} className="inline-flex items-center gap-2 text-[0.92rem] font-medium text-white [text-shadow:0_1px_10px_rgb(0_0_0/0.45)] sm:text-[1rem] lg:border-l lg:border-white/30 lg:px-5 lg:first:border-l-0 lg:first:pl-0">
            <Icono className="h-[1.15rem] w-[1.15rem] shrink-0 text-white/90 sm:h-5 sm:w-5" />
            {titulo}
            <span className="sr-only">: {texto}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
