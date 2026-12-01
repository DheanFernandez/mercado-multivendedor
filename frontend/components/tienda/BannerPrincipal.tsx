"use client";

import Image from "next/image";
import Link from "next/link";
import { type KeyboardEvent, type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import { IconoFlechaDerecha } from "@/components/iconos";

export interface FotoBanner {
  src: string;
  /** Texto alternativo: describe la foto, no el mensaje. */
  alt: string;
  /** Atribución exigida por la licencia (CC BY 4.0): autor, licencia y enlace a la página de origen. */
  credito: { autor: string; licencia: string; url: string };
}

export interface MensajeBanner {
  etiqueta: string;
  titulo: string;
  texto: string;
  accion: { href: string; texto: string };
  foto?: FotoBanner;
}

export const INTERVALO_CARRUSEL_MS = 5500;
const UMBRAL_GESTO_PX = 48;

function useMovimientoReducido() {
  const [reducido, setReducido] = useState(false);
  useEffect(() => {
    const mq = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    if (!mq) return;
    const actualizar = () => setReducido(mq.matches);
    actualizar();
    mq.addEventListener?.("change", actualizar);
    return () => mq.removeEventListener?.("change", actualizar);
  }, []);
  return reducido;
}

const claseFlecha =
  "absolute top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-marca-800 opacity-0 shadow-md transition-[opacity,transform] duration-200 hover:bg-white active:scale-95 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white group-hover/carrusel:opacity-100 sm:flex";

/**
 * Carrusel principal del inicio (spec 007; WCAG 2.2.2). Mensajes editoriales sin precios, descuentos ni campañas
 * inventadas. Avanza solo cada 5,5 s, pero se detiene mientras el puntero o el foco están dentro, durante un gesto, con el
 * botón «Pausar» y cuando la pestaña no está visible; con «reducir movimiento» nunca avanza solo. Flechas, indicadores,
 * gestos táctiles y teclado (← →). Altura fija: no provoca saltos de diseño. Solo se animan `transform` y `opacity`.
 */
export function BannerPrincipal({ mensajes }: { mensajes: MensajeBanner[] }) {
  const total = mensajes.length;
  const [actual, setActual] = useState(0);
  const [pausadoUsuario, setPausadoUsuario] = useState(false);
  const [interaccion, setInteraccion] = useState(false);
  const [arrastre, setArrastre] = useState(0);
  const reducido = useMovimientoReducido();
  const gesto = useRef<{ x: number; y: number; id: number; horizontal?: boolean } | null>(null);

  const ir = useCallback((i: number) => setActual(((i % total) + total) % total), [total]);
  const automatico = total > 1 && !pausadoUsuario && !interaccion && !reducido;

  useEffect(() => {
    if (!automatico) return;
    // Se reinicia en cada cambio de diapositiva: el usuario siempre ve el intervalo completo.
    const t = setTimeout(() => {
      if (document.visibilityState !== "hidden") setActual((a) => (a + 1) % total);
    }, INTERVALO_CARRUSEL_MS);
    return () => clearTimeout(t);
  }, [automatico, total, actual]);

  if (total === 0) return null;

  function alPresionar(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" || total < 2) return;
    gesto.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
    setInteraccion(true);
  }
  function alMover(e: PointerEvent<HTMLDivElement>) {
    const g = gesto.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (g.horizontal === undefined && Math.abs(dx) + Math.abs(dy) > 8) g.horizontal = Math.abs(dx) > Math.abs(dy);
    if (g.horizontal) setArrastre(dx);
  }
  function alSoltar(e: PointerEvent<HTMLDivElement>) {
    const g = gesto.current;
    if (!g || g.id !== e.pointerId) return;
    if (g.horizontal && Math.abs(arrastre) > UMBRAL_GESTO_PX) ir(actual + (arrastre < 0 ? 1 : -1));
    gesto.current = null;
    setArrastre(0);
    setInteraccion(false);
  }
  function alTeclear(e: KeyboardEvent<HTMLElement>) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    ir(actual + (e.key === "ArrowRight" ? 1 : -1));
  }

  // En los extremos el gesto ofrece resistencia (no hay diapositiva más allá).
  const borde = (actual === 0 && arrastre > 0) || (actual === total - 1 && arrastre < 0);
  const dx = arrastre * (borde ? 0.35 : 1);

  return (
    <section
      aria-roledescription="carrusel"
      aria-label="Mensajes del mercado"
      onKeyDown={alTeclear}
      onMouseEnter={() => setInteraccion(true)}
      onMouseLeave={() => setInteraccion(false)}
      onFocus={() => setInteraccion(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setInteraccion(false)}
      className="group/carrusel relative isolate overflow-hidden rounded-3xl bg-marca-800 text-white"
    >
      <div
        onPointerDown={alPresionar}
        onPointerMove={alMover}
        onPointerUp={alSoltar}
        onPointerCancel={alSoltar}
        aria-live={automatico ? "off" : "polite"}
        className="flex h-[15.5rem] touch-pan-y select-none sm:h-[18rem] lg:h-[20rem]"
        style={{
          transform: `translate3d(calc(${-actual * 100}% + ${dx}px), 0, 0)`,
          transition: arrastre ? "none" : reducido ? "none" : "transform 560ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        {mensajes.map((m, i) => (
          <div
            key={m.titulo}
            role="group"
            aria-roledescription="diapositiva"
            aria-label={`${i + 1} de ${total}`}
            aria-hidden={i !== actual}
            inert={i !== actual}
            className="relative h-full w-full shrink-0 overflow-hidden"
          >
            {m.foto ? (
              <>
                <Image src={m.foto.src} alt={m.foto.alt} fill priority={i === 0} sizes="(min-width: 1280px) 1216px, 100vw" className="object-cover" draggable={false} />
                {/* Velo para que el texto blanco tenga contraste ≥ 4,5:1 sobre cualquier zona de la foto. */}
                <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(90deg,rgb(14_40_24/0.93)_0%,rgb(14_40_24/0.8)_48%,rgb(14_40_24/0.18)_100%)]" />
              </>
            ) : (
              <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(120%_120%_at_100%_0%,var(--color-marca-600)_0%,var(--color-marca-800)_55%,var(--color-marca-900)_100%)]" />
            )}
            <div className="relative flex h-full max-w-xl flex-col justify-center px-6 pb-9 sm:px-10 lg:px-12">
              <p className="text-sm font-semibold text-marca-200">{m.etiqueta}</p>
              {i === actual ? (
                <h2 className="mt-1.5 text-balance text-[1.6rem] font-extrabold leading-[1.08] tracking-[-0.025em] sm:text-[2.35rem]">{m.titulo}</h2>
              ) : (
                <p className="mt-1.5 text-balance text-[1.6rem] font-extrabold leading-[1.08] tracking-[-0.025em] sm:text-[2.35rem]">{m.titulo}</p>
              )}
              <p className="mt-2 line-clamp-2 max-w-md text-[0.95rem] leading-relaxed text-white/90 sm:text-base">{m.texto}</p>
              <Link
                href={m.accion.href}
                className="mt-4 inline-flex w-fit items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-marca-800 transition-[transform,background-color] duration-150 hover:bg-marca-50 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-marca-800"
              >
                {m.accion.texto}
                <IconoFlechaDerecha className="h-4 w-4" />
              </Link>
            </div>
            {m.foto && (
              <p className="absolute bottom-3 right-3 max-w-[55%] truncate text-right text-[0.68rem] text-white/85 sm:right-4">
                Foto ilustrativa:{" "}
                <a href={m.foto.credito.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-white">
                  {m.foto.credito.autor}, {m.foto.credito.licencia}
                </a>
              </p>
            )}
          </div>
        ))}
      </div>

      {total > 1 && (
        <>
          <button type="button" onClick={() => ir(actual - 1)} aria-label="Mensaje anterior" className={`${claseFlecha} left-3`}>
            <IconoFlechaDerecha className="h-5 w-5 rotate-180" />
          </button>
          <button type="button" onClick={() => ir(actual + 1)} aria-label="Mensaje siguiente" className={`${claseFlecha} right-3`}>
            <IconoFlechaDerecha className="h-5 w-5" />
          </button>
          <div className="absolute bottom-1.5 left-4 flex items-center sm:left-8 lg:left-10">
            <button
              type="button"
              onClick={() => setPausadoUsuario((p) => !p)}
              aria-label={pausadoUsuario ? "Reanudar el carrusel" : "Pausar el carrusel"}
              aria-pressed={pausadoUsuario}
              hidden={reducido}
              className="mr-1 flex h-8 w-8 items-center justify-center rounded-full text-white/90 transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                {pausadoUsuario ? <path d="M8 5.5v13l10.5-6.5z" /> : <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />}
              </svg>
            </button>
            {mensajes.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => ir(i)}
                aria-label={`Mostrar mensaje ${i + 1} de ${total}`}
                aria-current={i === actual ? "true" : undefined}
                className="group/punto flex h-8 items-center px-1 focus-visible:outline-none"
              >
                <span
                  aria-hidden="true"
                  className={`relative block h-1.5 overflow-hidden rounded-full transition-[width,background-color] duration-300 group-focus-visible/punto:outline group-focus-visible/punto:outline-2 group-focus-visible/punto:outline-offset-2 group-focus-visible/punto:outline-white ${
                    i === actual ? "w-7 bg-white/35" : "w-1.5 bg-white/55 group-hover/punto:bg-white/85"
                  }`}
                >
                  {i === actual && (
                    <span
                      key={`${actual}-${automatico}`}
                      className={`absolute inset-0 origin-left rounded-full bg-white ${automatico ? "animate-progreso-carrusel" : ""}`}
                    />
                  )}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
