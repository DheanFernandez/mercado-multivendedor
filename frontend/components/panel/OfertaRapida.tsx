"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { claseBoton, clasesCampo } from "@/components/comun";
import { guardarPromocion, quitarPromocion } from "@/lib/api";
import { precioTexto, precioValido } from "@/lib/formato";
import { mensajeError } from "@/lib/hooks";
import type { Producto, Promocion } from "@/lib/tipos";

/** Resumen corto de una promoción para la lista de productos. */
export function resumenPromocion(p: Promocion): string {
  if (p.tipo === "PRECIO_OFERTA") return `Oferta: ${precioTexto(p.precioOferta ?? "")}`;
  if (p.tipo === "REGALO") return `Regalo: ${p.productoBeneficio?.nombre ?? ""}`;
  return `${p.porcentajeDescuento} % en ${p.productoBeneficio?.nombre ?? "otro producto"}`;
}

interface Props {
  producto: Producto;
  promocion: Promocion | null | undefined;
  alCambiar: () => void;
}

/**
 * «Poner en oferta» en la propia lista de productos: un clic abre un campo con el precio de oferta y otro lo guarda. Para regalo o
 * descuento en otro producto lleva a la página del producto (más opciones). Con oferta puesta: resumen y «Quitar oferta».
 */
export function OfertaRapida({ producto, promocion, alCambiar }: Props) {
  const [abierto, setAbierto] = useState(false);
  const [precio, setPrecio] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();

  async function poner() {
    if (enviando) return;
    const p = precio.trim().replace(",", ".");
    if (!precioValido(p)) return setError("Escriba un precio mayor que cero con hasta 2 decimales (por ejemplo 6.90).");
    if (Number(p) >= Number(producto.precio)) return setError(`Debe ser menor que el precio actual (${precioTexto(producto.precio)}).`);
    setEnviando(true);
    setError(null);
    try {
      await guardarPromocion(producto.id, { tipo: "PRECIO_OFERTA", precioOferta: Number(p).toFixed(2) });
      setAbierto(false);
      setPrecio("");
      alCambiar();
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setEnviando(false);
    }
  }

  async function quitar() {
    if (enviando) return;
    setEnviando(true);
    setError(null);
    try {
      await quitarPromocion(producto.id);
      alCambiar();
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setEnviando(false);
    }
  }

  if (promocion) {
    return (
      <div className="flex flex-wrap items-center gap-2" data-testid="oferta-rapida">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${promocion.vigente ? "bg-red-600 text-white" : "bg-crema-200 text-tinta-media"}`}>{promocion.vigente ? resumenPromocion(promocion) : "Oferta vencida"}</span>
        <button type="button" className="text-sm font-semibold text-tinta-media underline-offset-2 hover:underline disabled:opacity-50" disabled={enviando} onClick={quitar}>Quitar oferta</button>
        <Link href={`/panel/productos/${producto.id}#oferta`} className="text-sm font-semibold text-marca-700 underline-offset-2 hover:underline">Cambiar</Link>
        {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
      </div>
    );
  }

  if (!abierto) {
    return (
      <button type="button" className="text-sm font-semibold text-marca-700 underline-offset-2 hover:underline" onClick={() => setAbierto(true)}>
        Poner en oferta
      </button>
    );
  }

  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded-xl bg-crema-100 p-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        void poner();
      }}
      noValidate
      aria-label={`Poner en oferta ${producto.nombre}`}
    >
      <div>
        <label htmlFor={id} className="block text-xs font-medium text-tinta-media">Precio de oferta (S/)</label>
        <input id={id} value={precio} onChange={(e) => setPrecio(e.target.value)} inputMode="decimal" autoComplete="off" placeholder={precioTexto(producto.precio).replace("S/ ", "")} autoFocus className={`${clasesCampo} !mt-0.5 w-32 !py-1.5`} />
      </div>
      <button type="submit" className={claseBoton("primario")} disabled={enviando}>{enviando ? "Guardando…" : "Poner oferta"}</button>
      <button type="button" className={claseBoton("secundario")} onClick={() => { setAbierto(false); setError(null); }}>Cancelar</button>
      <Link href={`/panel/productos/${producto.id}#oferta`} className="self-center text-xs font-semibold text-marca-700 underline-offset-2 hover:underline">Regalo o descuento en otro producto</Link>
      {error && <p role="alert" className="basis-full text-xs text-red-700">{error}</p>}
    </form>
  );
}
