"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { LineaCarrito } from "@/components/carrito/LineaCarrito";
import { Aviso, claseBoton } from "@/components/comun";
import { IconoCanasta, IconoFlechaDerecha, IconoPapelera, IconoTienda } from "@/components/iconos";
import { obtenerCarrito, vaciarCarrito } from "@/lib/api";
import { mensajeErrorCarrito, rotuloPuesto } from "@/lib/carrito";
import { precioTexto } from "@/lib/formato";
import { useCarga } from "@/lib/hooks";
import { useSesionCaducada } from "@/lib/useSesionCaducada";
import type { Carrito, GrupoPuesto } from "@/lib/tipos";

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Marco común: ruta de navegación y título «Mi carrito» (spec 004, CA-CAR-01). */
function Marco({ children, subtitulo }: { children: ReactNode; subtitulo?: string }) {
  return (
    <main className="flex-1 bg-white">
      {/* Margen inferior amplio en móvil: la barra de navegación y la barra de pago flotan sobre el final de la página. */}
      <div className="mx-auto w-full max-w-6xl px-4 pb-44 pt-6 sm:px-6 sm:pt-8 md:pb-14">
        <nav aria-label="Ruta de navegación" className="text-sm text-tinta-suave">
          <ol className="flex items-center gap-1.5">
            <li>
              <Link href="/catalogo" className="font-medium text-marca-700 hover:underline">
                Catálogo
              </Link>
            </li>
            <li aria-hidden="true">›</li>
            <li aria-current="page" className="font-medium text-tinta">
              Mi carrito
            </li>
          </ol>
        </nav>
        <h1 className="mt-2 text-[1.75rem] font-extrabold leading-[1.1] tracking-[-0.02em] text-tinta sm:text-[2.25rem]">Mi carrito</h1>
        {subtitulo && <p className="mt-1 text-sm text-tinta-suave">{subtitulo}</p>}
        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}

function Grupo({ grupo, alCambiar }: { grupo: GrupoPuesto; alCambiar: (c: Carrito) => void }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="overflow-hidden rounded-[1.5rem] bg-white shadow-tarjeta ring-1 ring-crema-200">
      <div className="flex items-center gap-3 bg-marca-50 px-4 py-3.5 sm:px-5">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-marca-700 shadow-sm ring-1 ring-marca-100">
          <IconoTienda className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={id} className="truncate text-base font-bold text-tinta">
            {rotuloPuesto(grupo.puesto)}
          </h2>
          <p className="text-xs text-tinta-media">{plural(grupo.items.length, "producto", "productos")} · se recoge en este puesto</p>
        </div>
      </div>
      <ul className="divide-y divide-crema-200 px-4 sm:px-5">
        {grupo.items.map((l) => (
          <LineaCarrito key={`${l.productoId}-${l.cantidad}`} linea={l} alCambiar={alCambiar} />
        ))}
      </ul>
      <p className="border-t border-crema-200 bg-crema-50 px-4 py-3 text-right text-[0.95rem] font-semibold text-tinta sm:px-5">Subtotal del puesto: {precioTexto(grupo.subtotal)}</p>
    </section>
  );
}

/** Resumen lateral (spec 004, CA-CAR-01 y CA-CAR-04): importes tal como los entrega la API. El pedido se confirma en /checkout (recojo y pago presencial; sin cobros en línea). */
function Resumen({ carrito }: { carrito: Carrito }) {
  const cta = useRef<HTMLAnchorElement>(null);
  const [ctaVisible, setCtaVisible] = useState(false);
  // La barra de pago de móvil se oculta cuando el botón del resumen ya está a la vista (no se duplican dos botones iguales).
  useEffect(() => {
    const el = cta.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const o = new IntersectionObserver(([e]) => setCtaVisible(e.isIntersecting), { threshold: 0.6 });
    o.observe(el);
    return () => o.disconnect();
  }, [carrito.requiereRevision]);
  const lineas = carrito.puestos.reduce((n, g) => n + g.items.length, 0);
  const varios = carrito.puestos.length > 1;
  return (
    <aside aria-label="Resumen del carrito" className="lg:sticky lg:top-24">
      <div className="space-y-4 rounded-[1.5rem] bg-white p-5 shadow-tarjeta ring-1 ring-crema-200">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-semibold text-tinta">Resumen</h2>
          <p className="text-sm text-tinta-suave">
            {plural(lineas, "producto", "productos")} · {plural(carrito.puestos.length, "puesto", "puestos")}
          </p>
        </div>
        {varios && (
          <ul aria-label="Subtotales por puesto" className="space-y-2 text-sm">
            {carrito.puestos.map((g) => (
              <li key={g.puesto.id} className="flex items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2 text-tinta-media">
                  <IconoTienda className="h-4 w-4 shrink-0 text-tinta-suave" />
                  <span className="truncate">{rotuloPuesto(g.puesto)}</span>
                </span>
                <span className="shrink-0 font-medium text-tinta">{precioTexto(g.subtotal)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="flex items-baseline justify-between border-t border-crema-200 pt-4 text-base font-semibold text-tinta">
          Total: <span className="text-2xl font-extrabold text-marca-700">{precioTexto(carrito.total)}</span>
        </p>
        <p className="rounded-xl bg-crema-100 px-3 py-2 text-xs text-tinta-media">
          Importe estimado: el precio y la disponibilidad se confirman al continuar. Recoge en cada puesto y paga ahí; no se cobra nada en línea.
        </p>
        {carrito.requiereRevision ? (
          <p className="text-xs font-medium text-red-700">Revise los productos marcados para continuar con el pedido.</p>
        ) : (
          <Link
            ref={cta}
            href="/checkout"
            className="group flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-marca-700 px-4 text-base font-bold text-white shadow-[0_10px_24px_-10px_rgb(35_130_74/0.7)] transition-[transform,background-color,box-shadow] duration-150 hover:bg-marca-800 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-700 focus-visible:ring-offset-2 motion-reduce:active:scale-100"
          >
            Continuar con el pedido
            <IconoFlechaDerecha className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
          </Link>
        )}
        <Link href="/catalogo" className={`${claseBoton("secundario")} w-full`}>
          Seguir comprando
        </Link>
      </div>
      {!carrito.requiereRevision && (
        <div
          aria-hidden={ctaVisible || undefined}
          className={`fixed inset-x-3 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-20 transition-[opacity,translate] duration-200 ease-[var(--ease-salida)] lg:hidden motion-reduce:transition-none ${ctaVisible ? "pointer-events-none translate-y-3 opacity-0" : ""}`}
        >
          <Link
            href="/checkout"
            tabIndex={ctaVisible ? -1 : undefined}
            aria-label={`Ir a confirmar el pedido, total ${precioTexto(carrito.total)}`}
            className="flex h-14 items-center justify-between gap-3 rounded-2xl bg-marca-700 pl-5 pr-4 text-white shadow-flotante transition-[transform,background-color] duration-150 hover:bg-marca-800 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-700 focus-visible:ring-offset-2 motion-reduce:active:scale-100"
          >
            <span className="flex flex-col leading-tight">
              <span className="text-[0.7rem] font-medium text-white/80">Total estimado</span>
              {/* El importe va en `data-total` y se pinta por CSS: el texto del total ya está en el resumen (un solo lugar para lectores de pantalla); el enlace lo anuncia en su `aria-label`. */}
              <span aria-hidden="true" data-total={precioTexto(carrito.total)} className="text-lg font-extrabold tabular-nums before:content-[attr(data-total)]" />
            </span>
            <span className="inline-flex items-center gap-1.5 text-sm font-bold">
              Continuar
              <IconoFlechaDerecha className="h-4 w-4" />
            </span>
          </Link>
        </div>
      )}
    </aside>
  );
}

/** Carrito del cliente agrupado por puesto (spec 002-carrito, CA-F2, CA-F3, CA-F9, CA-F11). El estado mostrado es siempre la respuesta de la API (RI-2). */
export function CarritoVista() {
  const carga = useCarga("carrito", obtenerCarrito);
  const [actual, setActual] = useState<Carrito | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [vaciando, setVaciando] = useState(false);
  const [errorVaciar, setErrorVaciar] = useState<string | null>(null);
  const sesionCaducada = useSesionCaducada();
  const carrito = actual ?? carga.datos;

  async function vaciar() {
    if (vaciando) return;
    setVaciando(true);
    setErrorVaciar(null);
    try {
      setActual(await vaciarCarrito());
      setConfirmando(false);
    } catch (err) {
      if (!sesionCaducada(err)) setErrorVaciar(mensajeErrorCarrito(err));
    } finally {
      setVaciando(false);
    }
  }

  if (carga.cargando && !carrito)
    return (
      <Marco>
        <p role="status" className="sr-only">
          Cargando carrito…
        </p>
        <div aria-hidden="true" className="grid animate-pulse items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="space-y-4">
            <div className="h-48 rounded-2xl bg-crema-100" />
            <div className="h-32 rounded-2xl bg-crema-100" />
          </div>
          <div className="h-56 rounded-2xl bg-crema-100" />
        </div>
      </Marco>
    );
  if (!carrito) {
    return (
      <Marco>
        <div className="space-y-3">
          <Aviso tipo="error">{carga.error ?? "No se pudo cargar el carrito."}</Aviso>
          <button type="button" className={claseBoton("secundario")} onClick={() => { setActual(null); carga.recargar(); }}>
            Reintentar
          </button>
        </div>
      </Marco>
    );
  }
  if (carrito.puestos.length === 0) {
    return (
      <Marco>
        <div className="flex flex-col items-center rounded-3xl bg-crema-100 px-6 py-14 text-center">
          <span aria-hidden="true" className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-marca-700">
            <IconoCanasta className="h-7 w-7" />
          </span>
          <p className="text-tinta-media">Su carrito está vacío.</p>
          <Link href="/catalogo" className={`${claseBoton("primario")} mt-5`}>
            Ver el catálogo
          </Link>
        </div>
      </Marco>
    );
  }
  return (
    <Marco subtitulo="Revise sus productos antes de continuar. Cada puesto prepara su parte.">
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          {carrito.requiereRevision && <Aviso tipo="error">Algunos productos requieren revisión: ajuste la cantidad o quítelos para continuar.</Aviso>}
          {carrito.puestos.map((g) => (
            <Grupo key={g.puesto.id} grupo={g} alCambiar={setActual} />
          ))}
          <div className="flex flex-wrap items-center justify-end gap-3">
            {confirmando ? (
              <div role="group" aria-label="Confirmar vaciado" className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium text-tinta">¿Vaciar todo el carrito?</p>
                <button type="button" className={claseBoton("peligro")} disabled={vaciando} onClick={() => void vaciar()}>
                  {vaciando ? "Vaciando…" : "Confirmar"}
                </button>
                <button type="button" className={claseBoton("secundario")} disabled={vaciando} onClick={() => setConfirmando(false)}>
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium text-tinta-media transition hover:bg-red-50 hover:text-red-700"
                onClick={() => setConfirmando(true)}
              >
                <IconoPapelera className="h-4 w-4" />
                Vaciar carrito
              </button>
            )}
          </div>
          {errorVaciar && <Aviso tipo="error">{errorVaciar}</Aviso>}
        </div>
        <Resumen carrito={carrito} />
      </div>
    </Marco>
  );
}
