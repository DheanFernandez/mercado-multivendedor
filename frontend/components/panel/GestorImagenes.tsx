"use client";

import { useState } from "react";
import { ImagenProducto, RotuloIlustrativa } from "@/components/catalogo/TarjetaProducto";
import { Aviso } from "@/components/comun";
import { IconoImagen } from "@/components/iconos";
import { eliminarImagen, subirImagen } from "@/lib/api";
import { mensajeError } from "@/lib/hooks";
import { MAX_ENTRADA, prepararImagen } from "@/lib/optimizarImagen";
import type { Producto } from "@/lib/tipos";

const MAX_FOTOS = 5;
const texto = (e: unknown) => (e instanceof Error && e.message ? e.message : mensajeError(e));

/**
 * Fotografías del producto (máx. 5), sin trámites: se eligen una o varias imágenes y se suben. Cualquier imagen que el
 * navegador pueda leer sirve (JPG, PNG, WebP, GIF, AVIF…): se convierte a WebP y, si pesa mucho, se reduce sola antes de
 * enviarla. No se pide declarar la procedencia. La primera foto es la que se ve en el catálogo.
 */
export function GestorImagenes({ producto, soloLectura, alCambiar }: { producto: Producto; soloLectura?: boolean; alCambiar: (p: Producto) => void }) {
  const [avisos, setAvisos] = useState<string[]>([]);
  const [trabajo, setTrabajo] = useState<string | null>(null);
  const ocupado = trabajo !== null;
  const libres = MAX_FOTOS - producto.imagenes.length;

  async function elegir(e: React.ChangeEvent<HTMLInputElement>) {
    const elegidos = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (elegidos.length === 0) return;
    const aSubir = elegidos.slice(0, libres);
    const problemas: string[] = [];
    if (elegidos.length > libres) problemas.push(`Solo caben ${MAX_FOTOS} fotos por producto: se subieron las primeras ${libres}.`);
    setAvisos([]);
    let actual = producto;
    for (const [i, archivo] of aSubir.entries()) {
      setTrabajo(aSubir.length > 1 ? `Subiendo foto ${i + 1} de ${aSubir.length}…` : "Subiendo foto…");
      try {
        if (archivo.size > MAX_ENTRADA) throw new Error("Pesa más de 15 MB. Elija una foto más liviana.");
        const lista = await prepararImagen(archivo);
        actual = await subirImagen(actual.id, lista, undefined, actual.nombre);
        alCambiar(actual);
      } catch (err) {
        problemas.push(`${archivo.name}: ${texto(err)}`);
      }
    }
    setAvisos(problemas);
    setTrabajo(null);
  }

  async function quitar(imagenId: string) {
    setTrabajo("Quitando foto…");
    setAvisos([]);
    try {
      alCambiar(await eliminarImagen(producto.id, imagenId));
    } catch (err) {
      setAvisos([texto(err)]);
    } finally {
      setTrabajo(null);
    }
  }

  return (
    <section aria-labelledby="titulo-imagenes" className="space-y-4">
      <div>
        <h2 id="titulo-imagenes" className="text-lg font-bold tracking-tight text-tinta">
          Fotos ({producto.imagenes.length}/{MAX_FOTOS})
        </h2>
        <p className="text-sm text-tinta-suave">La primera foto es la que se ve en el catálogo.</p>
      </div>
      {avisos.map((a) => (
        <Aviso key={a} tipo="error">{a}</Aviso>
      ))}

      {producto.imagenes.length > 0 && (
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-3 xl:grid-cols-5">
          {producto.imagenes.map((i, n) => (
            <li key={i.id}>
              <div className="relative aspect-square overflow-hidden rounded-2xl bg-crema-100 ring-1 ring-crema-200">
                <ImagenProducto url={i.url} alt={i.textoAlternativo ?? producto.nombre} />
                {i.procedencia === "ILUSTRATIVA" && <RotuloIlustrativa className="absolute bottom-1.5 left-1.5" />}
                {n === 0 && <span className="absolute left-1.5 top-1.5 rounded-full bg-marca-600 px-2 py-0.5 text-[0.65rem] font-bold text-white">Principal</span>}
              </div>
              {!soloLectura && (
                <button type="button" onClick={() => void quitar(i.id)} disabled={ocupado} className="mt-1 w-full rounded-lg py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50">
                  Quitar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {!soloLectura && libres > 0 && (
        <label
          className={`flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-marca-300 bg-marca-50 px-4 py-6 text-center transition-colors focus-within:ring-2 focus-within:ring-marca-600 hover:bg-marca-100 ${ocupado ? "pointer-events-none opacity-60" : ""}`}
        >
          <IconoImagen className="h-8 w-8 text-marca-700" />
          <span className="text-base font-semibold text-marca-800">{trabajo ?? (producto.imagenes.length === 0 ? "Agregar fotos" : "Agregar más fotos")}</span>
          <span className="text-xs text-tinta-suave">Elija una o varias imágenes del teléfono o del computador. Cualquier formato sirve.</span>
          <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => void elegir(e)} disabled={ocupado} />
        </label>
      )}
      {producto.imagenes.length === 0 && soloLectura && <p className="text-sm text-tinta-suave">Aún no hay fotos.</p>}
    </section>
  );
}
