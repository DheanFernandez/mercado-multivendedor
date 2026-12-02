import type { ReactNode } from "react";
import { type Miga, NavegacionRuta } from "@/components/NavegacionRuta";
import { ETIQUETA_ESTADO } from "@/lib/formato";

/**
 * Página interior. `ruta` (opcional) muestra el botón «Volver a …» y las migas de navegación encima del título. Escala tipográfica: título 1,75–2 rem con interlineado 1,1 y tracking negativo (los tamaños grandes lo
 * necesitan); el subtítulo opcional, a 0,95 rem y como máximo 70 caracteres por línea.
 */
export function Contenedor({ titulo, descripcion, acciones, ruta, children }: { titulo: string; descripcion?: ReactNode; acciones?: ReactNode; ruta?: Miga[]; children: ReactNode }) {
  return (
    // `pb` amplio en móvil: la barra inferior flotante no debe tapar el final de la página.
    <main className={`mx-auto w-full max-w-6xl flex-1 px-4 pb-32 sm:px-6 md:pb-14 ${ruta ? "pt-3 sm:pt-6" : "pt-7 sm:pt-10"}`}>
      <NavegacionRuta ruta={ruta} />
      <div className="mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[1.75rem] font-extrabold leading-[1.1] tracking-[-0.02em] text-tinta sm:text-[2rem]">{titulo}</h1>
          {descripcion && <p className="mt-2 max-w-[70ch] text-[0.95rem] leading-relaxed text-tinta-media">{descripcion}</p>}
        </div>
        {acciones && <div className="flex flex-wrap gap-2">{acciones}</div>}
      </div>
      {children}
    </main>
  );
}

export const clasesCampo =
  "mt-1 block w-full rounded-xl border border-crema-300 bg-white px-3 py-2.5 text-sm text-tinta focus:border-marca-500 focus:outline-none focus:ring-4 focus:ring-marca-500/20 disabled:bg-crema-100 disabled:text-tinta-suave";

export function Seleccion({ etiqueta, children, ...resto }: React.SelectHTMLAttributes<HTMLSelectElement> & { etiqueta: string }) {
  return (
    <label className="block text-sm font-medium text-tinta-media">
      {etiqueta}
      <select {...resto} className={clasesCampo}>
        {children}
      </select>
    </label>
  );
}

export function Entrada({ etiqueta, ...resto }: React.InputHTMLAttributes<HTMLInputElement> & { etiqueta: string }) {
  return (
    <label className="block text-sm font-medium text-tinta-media">
      {etiqueta}
      <input {...resto} className={clasesCampo} />
    </label>
  );
}

export const claseBoton = (variante: "primario" | "secundario" | "peligro" = "primario") =>
  `inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold transition-[background-color,color,transform] duration-150 ease-[var(--ease-salida)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 focus-visible:ring-offset-2 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 motion-reduce:active:scale-100 ${
    variante === "primario"
      ? "bg-marca-600 text-white shadow-sm hover:bg-marca-700"
      : variante === "peligro"
        ? "bg-red-600 text-white hover:bg-red-700"
        : "bg-crema-100 text-tinta hover:bg-crema-200"
  }`;

export function Insignia({ estado }: { estado: string }) {
  const e = ETIQUETA_ESTADO[estado] ?? { texto: estado, clases: "bg-crema-100 text-tinta-media" };
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${e.clases}`}>{e.texto}</span>;
}

export function Aviso({ tipo, children }: { tipo: "error" | "ok" | "info"; children: ReactNode }) {
  const color = tipo === "error" ? "bg-red-50 text-red-800" : tipo === "ok" ? "bg-marca-100 text-marca-800" : "bg-crema-100 text-tinta-media";
  return (
    <p role={tipo === "error" ? "alert" : "status"} className={`rounded-xl px-3 py-2 text-sm ${color}`}>
      {children}
    </p>
  );
}

export const Cargando = ({ texto = "Cargando…" }: { texto?: string }) => (
  <p className="py-8 text-center text-sm text-tinta-suave" role="status">
    {texto}
  </p>
);

export function Paginacion({ pagina, totalPaginas, alCambiar }: { pagina: number; totalPaginas: number; alCambiar: (p: number) => void }) {
  if (totalPaginas <= 1) return null;
  return (
    <nav aria-label="Paginación" className="mt-8 flex items-center justify-center gap-3 text-sm">
      <button type="button" className={claseBoton("secundario")} disabled={pagina <= 1} onClick={() => alCambiar(pagina - 1)}>
        Anterior
      </button>
      <span className="text-tinta-media">
        Página {pagina} de {totalPaginas}
      </span>
      <button type="button" className={claseBoton("secundario")} disabled={pagina >= totalPaginas} onClick={() => alCambiar(pagina + 1)}>
        Siguiente
      </button>
    </nav>
  );
}

/** Las listas de administración no devuelven total: si la página llega llena se asume que existe una siguiente. */
export const totalPaginasEstimado = (pagina: number, recibidos: number, limite: number) => (recibidos >= limite ? pagina + 1 : pagina);
