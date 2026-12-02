"use client";

import { type FormEvent, useState } from "react";
import { Aviso } from "@/components/comun";
import { MiniaturaProducto } from "@/components/catalogo/MiniaturaProducto";
import { IconoMas, IconoMenos, IconoPapelera } from "@/components/iconos";
import { actualizarCantidadCarrito, quitarDelCarrito } from "@/lib/api";
import { MAX_CANTIDAD, mensajeErrorCarrito, textoEstadoLinea, validarCantidad } from "@/lib/carrito";
import { cantidadMinima, esFraccionable, formatearCantidad, nombreUnidadPlural, pasoCantidad, restarCantidades, sumarCantidades, textoNumero } from "@/lib/cantidades";
import { precioTexto, unidadCorta } from "@/lib/formato";
import type { Carrito, LineaCarrito as Linea } from "@/lib/tipos";
import { useSesionCaducada } from "@/lib/useSesionCaducada";

const claseBotonPaso =
  "flex h-8 w-8 items-center sm:h-9 sm:w-9 justify-center rounded-lg text-tinta transition-[transform,background-color] hover:bg-white active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 disabled:cursor-not-allowed disabled:opacity-35";
const claseAccionTexto =
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-2 text-sm sm:px-3 font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Una línea del carrito (spec 002-carrito, CA-F2, CA-F4–CA-F7, CA-F10; presentación: spec 004, CA-CAR-02 y CA-CAR-03).
 * Cada operación devuelve el carrito completo, que el padre muestra tal cual (RI-2). Los importes se muestran como llegan de
 * la API: no se suman ni multiplican (RI-1). Mientras una solicitud está en curso, los controles de la línea se bloquean para
 * no cruzar solicitudes (plan R4). Los botones −/+ envían la cantidad ±1 con la misma operación que «Actualizar».
 */
export function LineaCarrito({ linea, alCambiar }: { linea: Linea; alCambiar: (carrito: Carrito) => void }) {
  const [texto, setTexto] = useState(textoNumero(linea.cantidad));
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sesionCaducada = useSesionCaducada();
  const nombre = linea.nombre ?? "producto";
  const aviso = textoEstadoLinea(linea);
  const noDisponible = linea.estado === "NO_DISPONIBLE";
  // El servidor decide (R4); estos límites solo evitan enviar solicitudes que rechazaría con seguridad.
  const tope = Math.min(MAX_CANTIDAD, linea.disponible);
  // Peso y volumen: de un cuarto en un cuarto; el resto de unidades, de uno en uno (se puede escribir cualquier valor válido).
  const salto = pasoCantidad(linea.unidadVenta);
  const minimo = cantidadMinima(linea.unidadVenta);
  const fraccionable = esFraccionable(linea.unidadVenta);
  const textoSalto = fraccionable ? `${textoNumero(salto)} ${nombreUnidadPlural(linea.unidadVenta)}` : "uno";

  async function ejecutar(operacion: () => Promise<Carrito>) {
    if (enviando) return;
    setError(null);
    setEnviando(true);
    try {
      alCambiar(await operacion());
    } catch (err) {
      if (!sesionCaducada(err)) setError(mensajeErrorCarrito(err));
    } finally {
      setEnviando(false);
    }
  }

  function actualizar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = validarCantidad(texto, linea.unidadVenta);
    if (!v.ok) return setError(v.mensaje);
    void ejecutar(() => actualizarCantidadCarrito(linea.productoId, v.valor));
  }

  const paso = (delta: 1 | -1) => void ejecutar(() => actualizarCantidadCarrito(linea.productoId, delta > 0 ? sumarCantidades(linea.cantidad, salto) : restarCantidades(linea.cantidad, salto)));

  const quitar = (
    <button
      type="button"
      className={`${claseAccionTexto} text-tinta-media hover:bg-red-50 hover:text-red-700`}
      disabled={enviando}
      onClick={() => void ejecutar(() => quitarDelCarrito(linea.productoId))}
    >
      <IconoPapelera className="h-4 w-4" />
      {/* En pantallas estrechas solo se ve el icono; el nombre accesible sigue siendo «Quitar». */}
      <span className="sr-only sm:not-sr-only">Quitar</span>
    </button>
  );
  const guardando = enviando && (
    <span role="status" className="text-sm text-tinta-suave">
      Guardando…
    </span>
  );

  // Regalo de una promoción: se muestra sin costo y sin controles (no se edita ni se quita; depende de lo que compró).
  if (linea.esRegalo) {
    return (
      <li data-estado={linea.estado} data-regalo className="flex gap-3 py-4 sm:gap-4 sm:py-5">
        <MiniaturaProducto productoId={linea.productoId} className="h-[4.5rem] w-[4.5rem] sm:h-24 sm:w-24" />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-semibold text-tinta">
            {linea.nombre}
            <span className="rounded-full bg-marca-600 px-2 py-0.5 text-xs font-bold text-white">Regalo</span>
          </p>
          <p className="text-sm text-tinta-suave">
            {formatearCantidad(linea.cantidad, linea.unidadVenta)}
            {linea.precioLista && (
              <>
                {" · "}
                <s>{precioTexto(linea.precioLista)} / {unidadCorta(linea.unidadVenta ?? "")}</s>
              </>
            )}
          </p>
          {linea.promocion && <p className="text-sm font-medium text-marca-800">{linea.promocion}</p>}
        </div>
        <p data-subtotal-linea className="shrink-0 text-base font-bold text-marca-700">Gratis</p>
      </li>
    );
  }

  return (
    <li
      data-estado={linea.estado}
      className={`flex gap-3 py-4 sm:gap-4 sm:py-5 ${aviso ? "-mx-2 rounded-xl border-l-4 border-amber-500 bg-amber-50 px-2" : ""}`}
    >
      <MiniaturaProducto productoId={linea.productoId} className="h-[4.5rem] w-[4.5rem] sm:h-24 sm:w-24" />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            {linea.nombre && <p className="font-semibold text-tinta">{linea.nombre}</p>}
            {linea.precioUnitario && (
              <p className="text-sm text-tinta-suave">
                {linea.precioLista && (
                  <>
                    <s data-precio-original>{precioTexto(linea.precioLista)} / {unidadCorta(linea.unidadVenta ?? "")}</s>
                    <br />
                  </>
                )}
                <span className={linea.precioLista ? "font-semibold text-marca-700" : ""}>{precioTexto(linea.precioUnitario)}</span> / {unidadCorta(linea.unidadVenta ?? "")}
                {linea.presentacion ? ` · ${linea.presentacion}` : ""}
              </p>
            )}
            {linea.promocion && <p className="text-sm font-medium text-marca-800">{linea.promocion}</p>}
            {aviso && <p className="text-sm font-medium text-amber-800">{aviso}</p>}
          </div>
          {linea.subtotal && (
            <p data-subtotal-linea className={`shrink-0 animate-aparecer text-base font-bold tabular-nums ${aviso ? "text-tinta-suave line-through" : "text-marca-700"}`}>
              {precioTexto(linea.subtotal)}
            </p>
          )}
        </div>
        {noDisponible ? (
          <div className="flex flex-wrap items-center gap-2">
            {quitar}
            {guardando}
          </div>
        ) : (
          <form onSubmit={actualizar} noValidate className="flex flex-wrap items-center gap-x-1 gap-y-1 sm:gap-x-2">
            <div className="inline-flex items-center rounded-xl bg-crema-100 p-0.5 ring-1 ring-crema-200">
              <button type="button" className={claseBotonPaso} aria-label={`Restar ${textoSalto} a ${nombre}`} disabled={enviando || restarCantidades(linea.cantidad, salto) < minimo} onClick={() => paso(-1)}>
                <IconoMenos className="h-4 w-4" />
              </button>
              <input
                aria-label={`Cantidad de ${nombre}`}
                inputMode={fraccionable ? "decimal" : "numeric"}
                autoComplete="off"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                disabled={enviando}
                className={`${fraccionable ? "w-14 sm:w-16" : "w-11 sm:w-14"} border-0 bg-transparent px-1 py-1.5 text-center text-sm font-medium text-tinta focus:outline-none focus:ring-2 focus:ring-marca-600/30 disabled:text-tinta-suave`}
              />
              <button type="button" className={claseBotonPaso} aria-label={`Sumar ${textoSalto} a ${nombre}`} disabled={enviando || sumarCantidades(linea.cantidad, salto) > tope} onClick={() => paso(1)}>
                <IconoMas className="h-4 w-4" />
              </button>
            </div>
            {/* Solo se muestra al escribir una cantidad distinta (o al enfocarlo con el teclado): los botones −/+ ya actualizan. */}
            <button
              type="submit"
              className={`${claseAccionTexto} text-marca-800 hover:bg-marca-50 ${texto.trim() === textoNumero(linea.cantidad) ? "sr-only focus-visible:not-sr-only" : "animate-aparecer"}`}
              disabled={enviando}
            >
              Actualizar
            </button>
            {quitar}
            {guardando}
          </form>
        )}
        {error && <Aviso tipo="error">{error}</Aviso>}
      </div>
    </li>
  );
}
