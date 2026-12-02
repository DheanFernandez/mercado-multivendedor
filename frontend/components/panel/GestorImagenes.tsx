"use client";

import { useId, useState } from "react";
import { ImagenProducto, RotuloIlustrativa } from "@/components/catalogo/TarjetaProducto";
import { Aviso, claseBoton } from "@/components/comun";
import { eliminarImagen, subirImagen } from "@/lib/api";
import { mensajeError } from "@/lib/hooks";
import { MAX_ENTRADA, MAX_SUBIDA, optimizarImagen } from "@/lib/optimizarImagen";
import { indicioDeIA } from "@/lib/origenImagen";
import type { ProcedenciaImagen, Producto } from "@/lib/tipos";

const TIPOS = ["image/jpeg", "image/png", "image/webp"];

/**
 * Fotografías del producto (máx. 5). El comerciante declara qué es cada imagen: foto propia, foto autorizada o una imagen
 * ilustrativa / creada con IA (spec 007, CA-UI-13: nunca fotos de terceros sin permiso). Una imagen generada con IA NUNCA puede
 * registrarse como foto propia: si el archivo trae marcas de IA se obliga a declararla ilustrativa, y el servidor lo repite.
 * Antes de subirla se optimiza en el navegador (WebP ≤ 1600 px, sin metadatos); el servidor vuelve a validar tipo real y tamaño.
 */
export function GestorImagenes({ producto, soloLectura, alCambiar }: { producto: Producto; soloLectura?: boolean; alCambiar: (p: Producto) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [estado, setEstado] = useState<"listo" | "optimizando" | "subiendo">("listo");
  const [autorizada, setAutorizada] = useState(false);
  const [procedencia, setProcedencia] = useState<ProcedenciaImagen>("PROPIA");
  const [detalle, setDetalle] = useState("");
  const idAutorizada = useId();
  const idDetalle = useId();
  const faltaDetalle = procedencia === "AUTORIZADA" && detalle.trim().length < 3;
  const puedeElegir = autorizada && !faltaDetalle && estado === "listo";
  const ocupado = estado !== "listo";

  async function elegir(e: React.ChangeEvent<HTMLInputElement>) {
    const original = e.target.files?.[0];
    e.target.value = "";
    if (!original) return;
    if (!autorizada) return setError("Confirme que la fotografía es suya o que tiene permiso para publicarla.");
    if (faltaDetalle) return setError("Indique quién autorizó la fotografía y en qué condiciones.");
    if (!TIPOS.includes(original.type)) return setError("Solo se admiten imágenes JPEG, PNG o WebP.");
    if (original.size > MAX_ENTRADA) return setError("La imagen elegida no puede superar 15 MB.");
    setError(null);
    try {
      // Se revisa el archivo ORIGINAL: al optimizarlo se pierden los metadatos que delatan una imagen generada con IA.
      if (procedencia !== "ILUSTRATIVA" && (await indicioDeIA(original))) {
        setProcedencia("ILUSTRATIVA");
        return setError("Esta imagen indica que fue creada con inteligencia artificial, así que no puede presentarse como fotografía suya ni autorizada. Hemos marcado «imagen ilustrativa»: confirme y vuelva a elegir el archivo.");
      }
      setEstado("optimizando");
      const archivo = await optimizarImagen(original);
      if (archivo.size > MAX_SUBIDA) return setError("Incluso optimizada, la imagen supera 2 MB. Pruebe con una foto de menor resolución.");
      setEstado("subiendo");
      alCambiar(await subirImagen(producto.id, archivo, { procedencia, detalleProcedencia: procedencia === "AUTORIZADA" ? detalle : undefined }, producto.nombre));
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEstado("listo");
    }
  }

  async function quitar(imagenId: string) {
    setEstado("subiendo");
    setError(null);
    try {
      alCambiar(await eliminarImagen(producto.id, imagenId));
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEstado("listo");
    }
  }

  return (
    <section aria-labelledby="titulo-imagenes" className="space-y-3">
      <div>
        <h2 id="titulo-imagenes" className="text-lg font-bold tracking-tight text-tinta">
          Fotografías ({producto.imagenes.length}/5)
        </h2>
        <p className="text-sm text-tinta-suave">La primera foto es la que se ve en el catálogo.</p>
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <ul className="flex flex-wrap gap-3">
        {producto.imagenes.map((i) => (
          <li key={i.id} className="w-28">
            <div className="relative aspect-square overflow-hidden rounded-2xl bg-crema-100">
              <ImagenProducto url={i.url} alt={i.textoAlternativo ?? producto.nombre} />
              {i.procedencia === "ILUSTRATIVA" && <RotuloIlustrativa className="absolute bottom-1.5 left-1.5" />}
            </div>
            <p className="mt-1 text-center text-[0.7rem] text-tinta-suave">
              {i.procedencia === "PROPIA" ? "Foto propia" : i.procedencia === "AUTORIZADA" ? "Foto autorizada" : i.procedencia === "ILUSTRATIVA" ? "Imagen ilustrativa" : "Procedencia no registrada"}
            </p>
            {!soloLectura && (
              <button type="button" onClick={() => quitar(i.id)} disabled={ocupado} className="mt-1 w-full rounded-lg py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50">
                Quitar
              </button>
            )}
          </li>
        ))}
        {producto.imagenes.length === 0 && <li className="text-sm text-tinta-suave">Aún no hay fotografías.</li>}
      </ul>
      {!soloLectura && producto.imagenes.length < 5 && (
        <div className="space-y-2.5">
          <fieldset className="space-y-1.5">
            <legend className="mb-1 text-sm font-medium text-tinta-media">Procedencia de la fotografía</legend>
            {([
              ["PROPIA", "La tomé yo o mi personal"],
              ["AUTORIZADA", "Tengo autorización de quien la tomó"],
              ["ILUSTRATIVA", "Es una ilustración o una imagen creada con inteligencia artificial"],
            ] as const).map(([valor, texto]) => (
              <label key={valor} className="flex items-center gap-2.5 text-sm text-tinta">
                <input type="radio" name={`procedencia-${producto.id}`} value={valor} checked={procedencia === valor} onChange={() => setProcedencia(valor)} className="h-4 w-4 shrink-0 accent-marca-600" />
                {texto}
              </label>
            ))}
            {procedencia === "ILUSTRATIVA" && (
              <p className="text-xs leading-relaxed text-tinta-suave">Se mostrará con la etiqueta «Imagen ilustrativa». Una imagen creada con IA no es una fotografía real de lo que vende: no la presente como tal.</p>
            )}
          </fieldset>
          {procedencia === "AUTORIZADA" && (
            <label htmlFor={idDetalle} className="block text-sm font-medium text-tinta-media">
              Quién la autorizó y en qué condiciones
              <input id={idDetalle} value={detalle} onChange={(e) => setDetalle(e.target.value)} maxLength={300} placeholder="Ej.: fotógrafo Juan Pérez, permiso por escrito del 20/11/2026" className="mt-1 block w-full rounded-xl border border-crema-300 bg-white px-3 py-2.5 text-sm text-tinta focus:border-marca-500 focus:outline-none focus:ring-4 focus:ring-marca-500/20" />
            </label>
          )}
          <label htmlFor={idAutorizada} className="flex items-start gap-2.5 text-sm text-tinta-media">
            <input
              id={idAutorizada}
              type="checkbox"
              checked={autorizada}
              onChange={(e) => setAutorizada(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-marca-600"
            />
            {procedencia === "ILUSTRATIVA"
              ? "Tengo derecho a usar esta imagen y entiendo que se mostrará como imagen ilustrativa."
              : "La fotografía es mía o tengo permiso para publicarla, y muestra el producto que vendo."}
          </label>
          <label className={`${claseBoton("secundario")} ${puedeElegir ? "cursor-pointer" : "cursor-not-allowed opacity-60"}`} aria-disabled={!puedeElegir}>
            {estado === "optimizando" ? "Optimizando…" : estado === "subiendo" ? "Subiendo…" : "Agregar fotografía"}
            <input type="file" accept={TIPOS.join(",")} className="sr-only" onChange={elegir} disabled={!puedeElegir} />
          </label>
        </div>
      )}
      <p className="text-xs text-tinta-suave">JPEG, PNG o WebP de hasta 15 MB: se optimiza en su navegador (WebP, máx. 1600 px, sin datos de ubicación) antes de enviarse. Requiere el almacenamiento de imágenes configurado en el servidor.</p>
    </section>
  );
}
