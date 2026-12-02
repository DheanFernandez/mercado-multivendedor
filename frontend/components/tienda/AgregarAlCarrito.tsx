"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { IconoAlerta, IconoCerrar, IconoMas, IconoVisto } from "@/components/iconos";
import { agregarAlCarrito } from "@/lib/api";
import { mensajeErrorCarrito } from "@/lib/carrito";
import { type Sesion, useSesion } from "@/lib/hooks";
import type { ProductoCatalogo } from "@/lib/tipos";
import { useSesionCaducada } from "@/lib/useSesionCaducada";

export interface AvisoCarrito {
  id: number;
  tipo: "ok" | "error";
  texto: string;
}

/**
 * Agregar al carrito desde las tarjetas (spec 004, E4; CA-UI-07). Una sesión por vista (no una por tarjeta). Envía
 * `cantidad = 1` con la API existente del carrito (spec 002); el servidor decide stock y permisos. Un 401 cierra la sesión
 * y lleva al ingreso (CA-F7).
 */
export function useAgregarAlCarrito() {
  const sesion = useSesion();
  const sesionCaducada = useSesionCaducada();
  const [enviando, setEnviando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<AvisoCarrito | null>(null);
  /** Producto recién agregado: su botón muestra «Agregado» unos instantes (confirmación en el lugar de la acción). */
  const [agregado, setAgregado] = useState<string | null>(null);
  useEffect(() => {
    if (!agregado) return;
    const t = setTimeout(() => setAgregado(null), 1800);
    return () => clearTimeout(t);
  }, [agregado]);

  async function agregar(p: ProductoCatalogo) {
    if (enviando) return;
    setEnviando(p.id);
    setAgregado(null);
    try {
      await agregarAlCarrito(p.id, 1);
      setAgregado(p.id);
      setAviso({ id: Date.now(), tipo: "ok", texto: `${p.nombre} agregado al carrito` });
    } catch (e) {
      if (!sesionCaducada(e)) setAviso({ id: Date.now(), tipo: "error", texto: mensajeErrorCarrito(e) });
    } finally {
      setEnviando(null);
    }
  }

  const cerrarAviso = useCallback(() => setAviso(null), []);
  return { sesion, agregar, enviando, agregado, aviso, cerrarAviso };
}

const claseCirculo =
  "flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-marca-600 text-sm font-bold text-white shadow-sm transition-[transform,background-color] duration-150 ease-[var(--ease-salida)] hover:bg-marca-700 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed";

/**
 * Acción de la tarjeta (botón verde de ancho completo) según la sesión: cliente → agregar; visitante → ingresar; otros
 * roles → nada. Estados: listo («+ Agregar»), enviando (indicador giratorio), agregado (✓ durante 1,8 s). Los errores (sin
 * stock, sesión, red) se anuncian en el aviso flotante con el mensaje del servidor.
 */
export function BotonAgregar({
  producto,
  sesion,
  enviando,
  agregado = null,
  alAgregar,
}: {
  producto: ProductoCatalogo;
  sesion: Sesion;
  enviando: string | null;
  agregado?: string | null;
  alAgregar: (p: ProductoCatalogo) => void;
}) {
  // Spec 004, E6-B: sin unidades disponibles no se ofrece agregar (el servidor lo rechazaría igual).
  if (producto.disponible === false && (sesion.estado === "visitante" || sesion.estado === "cliente")) {
    return (
      <button type="button" disabled aria-label={`${producto.nombre}: agotado`} className={`${claseCirculo} bg-crema-300 text-tinta-media shadow-none hover:bg-crema-300`}>
        Agotado
      </button>
    );
  }
  if (sesion.estado === "visitante") {
    return (
      <Link href="/login" aria-label={`Ingresar para agregar ${producto.nombre} al carrito`} title="Ingresar para comprar" className={claseCirculo}>
        <IconoMas className="h-[1.1rem] w-[1.1rem]" />
        <span aria-hidden="true">Agregar</span>
      </Link>
    );
  }
  if (sesion.estado !== "cliente") return null; // cargando u otros roles (spec 002, CA-F8)
  const esteEnvia = enviando === producto.id;
  const listo = agregado === producto.id;
  return (
    <button
      type="button"
      onClick={() => alAgregar(producto)}
      disabled={enviando !== null}
      aria-busy={esteEnvia}
      aria-label={`Agregar ${producto.nombre} al carrito`}
      title="Agregar al carrito"
      className={`${claseCirculo} ${listo ? "bg-marca-700" : ""} ${enviando !== null && !esteEnvia ? "opacity-60" : ""}`}
    >
      {esteEnvia ? (
        <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
      ) : listo ? (
        <>
          <IconoVisto className="h-[1.1rem] w-[1.1rem] animate-confirmar" />
          <span aria-hidden="true">Agregado</span>
        </>
      ) : (
        <>
          <IconoMas className="h-[1.1rem] w-[1.1rem]" />
          <span aria-hidden="true">Agregar</span>
        </>
      )}
    </button>
  );
}

/**
 * Aviso flotante del carrito: encima de la barra inferior en móvil y abajo a la derecha en escritorio. El de éxito se
 * cierra solo a los 5 s; el de error permanece hasta cerrarlo.
 */
export function AvisoFlotanteCarrito({ aviso, alCerrar }: { aviso: AvisoCarrito | null; alCerrar: () => void }) {
  useEffect(() => {
    if (aviso?.tipo !== "ok") return;
    const t = setTimeout(alCerrar, 5000);
    return () => clearTimeout(t);
  }, [aviso, alCerrar]);

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-[calc(6.75rem+env(safe-area-inset-bottom))] z-40 flex justify-center md:inset-x-auto md:bottom-6 md:right-6">
      {aviso && (
        <div
          key={aviso.id}
          role={aviso.tipo === "ok" ? "status" : "alert"}
          className={`pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl px-4 py-3 text-sm shadow-flotante ring-1 transition duration-300 starting:translate-y-2 starting:opacity-0 ${
            aviso.tipo === "ok" ? "bg-tinta text-white ring-black/10" : "bg-white text-red-800 ring-red-200"
          }`}
        >
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${aviso.tipo === "ok" ? "bg-marca-500 text-white" : "bg-red-50 text-red-700"}`}>
            {aviso.tipo === "ok" ? <IconoVisto className="h-4 w-4" /> : <IconoAlerta className="h-4 w-4" />}
          </span>
          <p className="min-w-0 flex-1 font-medium">{aviso.texto}</p>
          {aviso.tipo === "ok" && (
            <Link href="/carrito" className="shrink-0 rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold transition hover:bg-white/25">
              Ver carrito
            </Link>
          )}
          <button type="button" onClick={alCerrar} aria-label="Cerrar aviso" className="shrink-0 rounded-full p-1.5 opacity-70 transition hover:opacity-100">
            <IconoCerrar className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
