import { situacionProducto } from "@/lib/publicacion";
import type { EstadoPublicacion } from "@/lib/tipos";

/** Marcas distintas por forma además del color (no se depende solo del color para distinguir los estados). */
function Marca({ clave }: { clave: string }) {
  const comun = { width: 14, height: 14, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (clave === "PUBLICADO")
    return (
      <svg {...comun}>
        <circle cx="8" cy="8" r="6.2" />
        <path d="m5.2 8.2 2 2 3.6-4" />
      </svg>
    );
  if (clave === "AGOTADO")
    return (
      <svg {...comun}>
        <circle cx="8" cy="8" r="6.2" />
        <path d="M5.2 8h5.6" />
      </svg>
    );
  if (clave === "OCULTO")
    return (
      <svg {...comun}>
        <path d="M2 8s2.2-4 6-4 6 4 6 4-2.2 4-6 4-6-4-6-4Z" />
        <path d="m3 13 10-10" />
      </svg>
    );
  return (
    <svg {...comun}>
      <path d="M3.5 2.5h6l3 3v8h-9z" />
      <path d="M9.5 2.5v3h3" />
    </svg>
  );
}

/** Situación visible del producto: Borrador, Publicado, Oculto o Agotado (publicado sin existencias). */
export function InsigniaSituacion({ estado, disponible, className = "" }: { estado: EstadoPublicacion; disponible?: number | null; className?: string }) {
  const s = situacionProducto(estado, disponible);
  return (
    <span data-situacion={s.clave} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ring-1 ring-inset ${s.clases} ${className}`}>
      <Marca clave={s.clave} />
      {s.texto}
    </span>
  );
}
