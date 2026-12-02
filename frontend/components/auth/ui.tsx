import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Marco de las pantallas de acceso (ingreso, registro, recuperación). En escritorio, una fotografía editorial con licencia
 * CC BY 2.0 (frontend/public/editorial/procedencia.json) y su crédito; en móvil, solo el formulario.
 */
export function Pagina({ titulo, children, pie }: { titulo: string; children: ReactNode; pie?: ReactNode }) {
  return (
    <main className="flex flex-1 items-center bg-crema-100 px-4 py-8 sm:py-12 lg:px-6">
      <div className="mx-auto grid w-full max-w-5xl overflow-hidden rounded-3xl bg-white shadow-tarjeta ring-1 ring-crema-200 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="relative hidden min-h-[30rem] lg:block">
          <Image src="/editorial/login-puesto.webp" alt="Puesto de mercado con berenjenas, calabacines y mandarinas ordenados en cajas" fill sizes="32rem" quality={85} className="object-cover" />
          <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(180deg,rgb(14_40_24/0)_40%,rgb(14_40_24/0.82)_100%)]" />
          <div className="absolute inset-x-0 bottom-0 p-8 text-white">
            <p className="text-2xl font-extrabold leading-tight tracking-tight">Los puestos del mercado, en un solo carrito.</p>
            <p className="mt-3 text-xs text-white/85">
              Foto ilustrativa:{" "}
              <a href="https://commons.wikimedia.org/wiki/File:Produce_stall_displays_eggplants_cucumbers_and_citrus_at_a_market.jpg" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                Shixart1985, CC BY 2.0
              </a>
            </p>
          </div>
        </div>
        <div className="flex flex-col justify-center px-6 py-8 sm:px-10 sm:py-12">
          <h1 className="mb-6 text-2xl font-extrabold tracking-tight text-tinta sm:text-3xl">{titulo}</h1>
          {children}
          {pie && <div className="mt-6 space-y-2 border-t border-crema-200 pt-5 text-sm text-tinta-media">{pie}</div>}
        </div>
      </div>
    </main>
  );
}

export function Campo(props: React.InputHTMLAttributes<HTMLInputElement> & { etiqueta: string }) {
  const { etiqueta, id, ...resto } = props;
  const campo = id ?? props.name;
  return (
    <label htmlFor={campo} className="mb-4 block text-sm font-medium text-tinta-media">
      {etiqueta}
      <input
        id={campo}
        {...resto}
        className="mt-1.5 block h-12 w-full rounded-xl border border-crema-300 bg-white px-3.5 text-tinta transition-[border-color,box-shadow] placeholder:text-tinta-suave hover:border-crema-400 focus:border-marca-500 focus:outline-none focus:ring-4 focus:ring-marca-500/20"
      />
    </label>
  );
}

export function Boton({ cargando, children, ...resto }: React.ButtonHTMLAttributes<HTMLButtonElement> & { cargando?: boolean }) {
  return (
    <button
      {...resto}
      disabled={cargando || resto.disabled}
      aria-busy={cargando || undefined}
      className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-marca-600 px-4 font-bold text-white shadow-sm transition-[transform,background-color] duration-150 hover:bg-marca-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {cargando && <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
      {cargando ? "Procesando…" : children}
    </button>
  );
}

export function Mensaje({ tipo, children }: { tipo: "error" | "ok"; children: ReactNode }) {
  const color = tipo === "error" ? "bg-red-50 text-red-800 ring-red-100" : "bg-marca-50 text-marca-800 ring-marca-100";
  return (
    <p role={tipo === "error" ? "alert" : "status"} className={`mb-4 animate-aparecer rounded-xl px-3.5 py-2.5 text-sm ring-1 ${color}`}>
      {children}
    </p>
  );
}

export const Enlace = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link href={href} className="font-semibold text-marca-700 underline-offset-4 hover:underline">
    {children}
  </Link>
);
