import { IconoVisto } from "@/components/iconos";

export interface PasoProducto {
  clave: string;
  titulo: string;
  /** Marca «listo» cuando el paso ya se cumplió. */
  hecho: boolean;
  /** Ancla de la sección dentro de la página. */
  enlace: string;
}

/**
 * Creación guiada: 1 Datos · 2 Fotografía · 3 Existencias · 4 Publicación. Cada paso lleva a su sección y muestra si ya está
 * hecho. Ninguno es obligatorio para guardar: lo ya guardado se conserva aunque falten la fotografía o las existencias.
 */
export function PasosProducto({ pasos, actual }: { pasos: PasoProducto[]; actual?: string }) {
  return (
    <nav aria-label="Pasos del producto">
      <ol className="grid grid-cols-2 gap-2 rounded-2xl bg-marca-50 p-2 sm:grid-cols-4">
        {pasos.map((p, i) => (
          <li key={p.clave}>
            <a
              href={p.enlace}
              aria-current={actual === p.clave ? "step" : undefined}
              className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 ${
                actual === p.clave ? "bg-white text-marca-800 shadow-sm" : "text-tinta-media hover:bg-white/70"
              }`}
            >
              <span
                aria-hidden="true"
                className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${p.hecho ? "bg-marca-600 text-white" : "bg-white text-marca-800 ring-1 ring-marca-300"}`}
              >
                {p.hecho ? <IconoVisto className="h-4 w-4" /> : i + 1}
              </span>
              <span className="min-w-0 leading-tight">
                {p.titulo}
                <span className="sr-only">{p.hecho ? " (hecho)" : " (pendiente)"}</span>
              </span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
