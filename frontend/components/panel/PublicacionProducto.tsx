"use client";

import { Aviso, claseBoton } from "@/components/comun";
import { InsigniaSituacion } from "@/components/panel/Situacion";
import { situacionProducto } from "@/lib/publicacion";
import type { Producto } from "@/lib/tipos";

interface Props {
  producto: Producto;
  /** Unidades disponibles (físico − reservado); null mientras se consultan. */
  disponible: number | null;
  soloLectura: boolean;
  ocupado: boolean;
  alCambiar: (accion: "PUBLICAR" | "DESACTIVAR") => void;
  /** Lleva a la sección de existencias. */
  alAgregarExistencias: () => void;
  idSeccion?: string;
}

/**
 * Paso 4 · Publicación. Distingue tres cosas que no son lo mismo: el borrador (no se ve), el producto oculto (se retiró del
 * catálogo) y el producto agotado (está publicado pero no hay existencias). «Ocultar» y «Agotado» no se confunden: ocultar lo
 * decide el comerciante; agotado lo decide el inventario.
 */
export function PublicacionProducto({ producto, disponible, soloLectura, ocupado, alCambiar, alAgregarExistencias, idSeccion = "publicacion" }: Props) {
  const s = situacionProducto(producto.estado, disponible);
  const sinFoto = producto.imagenes.length === 0;
  const sinStock = disponible !== null && disponible <= 0;
  const publicado = producto.estado === "PUBLICADO";

  return (
    <section id={idSeccion} aria-labelledby={`titulo-${idSeccion}`} className="scroll-mt-24 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id={`titulo-${idSeccion}`} className="text-lg font-bold tracking-tight text-tinta">
            Publicación del producto
          </h2>
          <p className="mt-0.5 max-w-[48ch] text-sm leading-relaxed text-tinta-suave" data-testid="explicacion-situacion">
            {s.explicacion}
          </p>
        </div>
        <InsigniaSituacion estado={producto.estado} disponible={disponible} />
      </div>

      {!soloLectura && (
        <>
          <div className="flex flex-wrap gap-2.5">
            {publicado ? (
              <>
                <button type="button" className={claseBoton("secundario")} disabled={ocupado} onClick={() => alCambiar("DESACTIVAR")}>
                  Ocultar del catálogo
                </button>
                {sinStock && (
                  <button type="button" className={claseBoton("primario")} onClick={alAgregarExistencias}>
                    Agregar existencias
                  </button>
                )}
              </>
            ) : (
              <button type="button" className={`${claseBoton("primario")} w-full px-8 py-3.5 text-base font-extrabold sm:w-auto`} disabled={ocupado} onClick={() => alCambiar("PUBLICAR")}>
                Publicar producto
              </button>
            )}
          </div>

          {!publicado && (sinFoto || sinStock) && (
            <Aviso tipo="info">
              {sinFoto && sinStock
                ? "Todavía no tiene fotografía ni existencias. Puede publicarlo igual: se mostrará como Agotado hasta que agregue mercadería."
                : sinFoto
                  ? "Todavía no tiene fotografía. Puede publicarlo igual y agregarla después."
                  : "Todavía no tiene existencias. Puede publicarlo igual: se mostrará como Agotado hasta que agregue mercadería."}
            </Aviso>
          )}
        </>
      )}

      <dl className="grid gap-2 text-sm sm:grid-cols-3">
        {([
          ["Publicado", "Se ve en el catálogo y se puede comprar."],
          ["Oculto", "Lo retiró usted del catálogo. No se ve."],
          ["Agotado", "Se ve, pero no se puede comprar porque no hay existencias."],
        ] as const).map(([t, d]) => (
          <div key={t} className={`rounded-xl px-3 py-2 ${s.texto === t ? "bg-crema-100 ring-1 ring-crema-300" : ""}`}>
            <dt className="font-semibold text-tinta">{t}</dt>
            <dd className="text-xs leading-snug text-tinta-suave">{d}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
