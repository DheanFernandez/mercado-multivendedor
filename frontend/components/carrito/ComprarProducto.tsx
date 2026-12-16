"use client";

import Link from "next/link";
import { type FormEvent, useId, useState } from "react";
import { Aviso, claseBoton } from "@/components/comun";
import { IconoBolsa } from "@/components/iconos";
import { agregarAlCarrito } from "@/lib/api";
import { MAX_CANTIDAD, mensajeErrorCarrito, validarCantidad } from "@/lib/carrito";
import { cantidadMinima, esFraccionable, nombreUnidadPlural, pasoCantidad, restarCantidades, sumarCantidades, textoNumero } from "@/lib/cantidades";
import { precioTexto } from "@/lib/formato";
import { useSesion } from "@/lib/hooks";
import type { Carrito } from "@/lib/tipos";
import { useSesionCaducada } from "@/lib/useSesionCaducada";

const claseBotonPaso =
  "flex h-12 w-12 shrink-0 items-center justify-center text-xl font-semibold text-tinta transition-[transform,background-color] duration-150 hover:bg-crema-200 active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-marca-600 disabled:opacity-40";

/**
 * Bloque de compra del detalle del producto (spec 002-carrito, CA-F1 y CA-F8). Selector de cantidad (− campo +) y botón
 * de ancho completo. Ocultar o mostrar controles según el rol es solo experiencia de usuario: el servidor autoriza cada
 * operación y decide el stock (un 409 muestra su mensaje).
 */
export function ComprarProducto({ productoId, agotado = false, unidadVenta }: { productoId: string; agotado?: boolean; unidadVenta?: string }) {
  const sesion = useSesion();
  const sesionCaducada = useSesionCaducada();
  const idCantidad = useId();
  const [cantidad, setCantidad] = useState("1");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [agregado, setAgregado] = useState<Carrito | null>(null);

  if (sesion.estado === "cargando") return <div aria-hidden="true" className="h-[4.75rem] animate-pulse rounded-2xl bg-crema-100" />;
  // Spec 004, E6-B: agotado no ofrece la compra a nadie (el servidor la rechazaría igual).
  if (agotado)
    return (
      <p role="status" className="rounded-2xl bg-crema-100 px-4 py-3.5 text-sm text-tinta-media">
        <span className="font-bold text-tinta">Agotado.</span> El puesto no tiene unidades disponibles en este momento.
      </p>
    );
  if (sesion.estado === "visitante") {
    return (
      <Link href="/login" className={`${claseBoton("primario")} w-full py-3.5 text-base`}>
        Ingresar para comprar
      </Link>
    );
  }
  if (sesion.estado === "otro") return <Aviso tipo="info">Solo los clientes compran en el marketplace.</Aviso>;

  // Peso y volumen: botones de un cuarto (kg o L); el resto de unidades, de uno en uno. Se puede escribir cualquier valor válido.
  const n = Number(cantidad.replace(",", "."));
  const saltoBase = pasoCantidad(unidadVenta);
  const minimo = cantidadMinima(unidadVenta);
  const paso = (d: 1 | -1) => {
    const base = Number.isFinite(n) && n >= minimo ? n : minimo;
    const siguiente = d > 0 ? sumarCantidades(base, saltoBase) : restarCantidades(base, saltoBase);
    setCantidad(textoNumero(Math.min(MAX_CANTIDAD, Math.max(minimo, siguiente))));
    setAgregado(null);
  };
  const unidadTexto = nombreUnidadPlural(unidadVenta);

  async function agregar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (enviando) return;
    const v = validarCantidad(cantidad, unidadVenta);
    setAgregado(null);
    if (!v.ok) return setError(v.mensaje);
    setError(null);
    setEnviando(true);
    try {
      setAgregado(await agregarAlCarrito(productoId, v.valor));
    } catch (err) {
      if (!sesionCaducada(err)) setError(mensajeErrorCarrito(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={agregar} noValidate className="space-y-3">
      <div className="flex items-end gap-3">
        <div>
          <label htmlFor={idCantidad} className="mb-1 block text-sm font-medium text-tinta-media">
            Cantidad
          </label>
          <div className="flex items-center overflow-hidden rounded-xl bg-crema-100 ring-1 ring-crema-200 focus-within:ring-2 focus-within:ring-marca-500">
            <button type="button" onClick={() => paso(-1)} disabled={enviando || !(n > minimo)} aria-label="Disminuir cantidad" className={claseBotonPaso}>
              −
            </button>
            <input
              id={idCantidad}
              name="cantidad"
              inputMode={esFraccionable(unidadVenta) ? "decimal" : "numeric"}
              autoComplete="off"
              value={cantidad}
              onChange={(e) => {
                setCantidad(e.target.value);
                setAgregado(null);
              }}
              disabled={enviando}
              className={`h-12 bg-transparent text-center text-lg font-bold tabular-nums text-tinta focus:outline-none ${esFraccionable(unidadVenta) ? "w-20" : "w-14"}`}
            />
            <button type="button" onClick={() => paso(1)} disabled={enviando || n >= MAX_CANTIDAD} aria-label="Aumentar cantidad" className={claseBotonPaso}>
              +
            </button>
          </div>
          {unidadTexto && <p className="mt-1 text-xs text-tinta-suave">{esFraccionable(unidadVenta) ? `En ${unidadTexto}: puede usar decimales (por ejemplo 1.5).` : `En ${unidadTexto}.`}</p>}
        </div>
        <button type="submit" className={`${claseBoton("primario")} h-12 flex-1 gap-2 text-base active:scale-[0.98]`} disabled={enviando}>
          {enviando ? (
            <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
          ) : (
            <IconoBolsa className="h-5 w-5" />
          )}
          {enviando ? "Agregando…" : "Agregar al carrito"}
        </button>
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {agregado && (
        <div className="animate-aparecer">
          <Aviso tipo="ok">
            Agregado al carrito. Total estimado: {precioTexto(agregado.total)}.{" "}
            <Link href="/carrito" className="font-semibold underline">
              Ver mi carrito
            </Link>
          </Aviso>
        </div>
      )}
    </form>
  );
}
