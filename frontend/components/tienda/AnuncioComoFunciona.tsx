"use client";

import { useEffect, useState } from "react";
import { IconoBolsa, IconoCaja, IconoCerrar, IconoLupa } from "@/components/iconos";

/** Cada anuncio dura lo mismo que la animación `anillo` de globals.css (`--animate-anillo`). */
const DURACION_MS = 4500;
const LARGO_ANILLO = 2 * Math.PI * 17;

/**
 * «¿Cómo funciona?» y sus tres pasos reales (carrito → pedido → recojo con pago presencial; sin cobros en línea). Primero
 * aparece la pregunta y, tras unos segundos, Explora, Agrega y Recoge, uno por uno y en ciclo.
 */
const ANUNCIOS = [
  { titulo: "¿Cómo funciona?", texto: "Compra en 3 simples pasos", Icono: IconoBolsa },
  { titulo: "1. Explora", texto: "Encuentra tus productos.", Icono: IconoLupa },
  { titulo: "2. Agrega", texto: "Selecciona y prepara tu carrito.", Icono: IconoBolsa },
  { titulo: "3. Recoge", texto: "Confirma tu pedido y paga al recoger.", Icono: IconoCaja },
] as const;

const CLAVE_CERRADO = "mercado:como-funciona-cerrado";

/**
 * Anuncio delgado y flotante en la esquina inferior izquierda (desde `md`: en móvil la barra inferior ya ocupa ese lugar y
 * no debe tapar la elección de productos). Rota solo; se detiene al pasar el cursor, al enfocarlo con el teclado y con
 * movimiento reducido (WCAG 2.2.2: se puede pausar y cerrar). Con movimiento reducido no avanza solo: un clic pasa al
 * siguiente. Un anillo alrededor del icono muestra el tiempo que falta para el siguiente anuncio.
 */
export function AnuncioComoFunciona() {
  const [i, setI] = useState(0);
  const [pausa, setPausa] = useState(false);
  const [cerrado, setCerrado] = useState(true); // cerrado hasta leer sessionStorage (evita parpadeo e hidratación distinta)
  const [reducido, setReducido] = useState(true);

  useEffect(() => {
    const mq = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    const actualizar = () => setReducido(!!mq?.matches);
    let guardado: string | null = null;
    try {
      guardado = sessionStorage.getItem(CLAVE_CERRADO);
    } catch {
      /* sin almacenamiento: se muestra igual */
    }
    // Tras montar, en un microtask (no de forma síncrona dentro del efecto).
    void Promise.resolve().then(() => {
      actualizar();
      setCerrado(guardado === "1");
    });
    mq?.addEventListener?.("change", actualizar);
    return () => mq?.removeEventListener?.("change", actualizar);
  }, []);

  useEffect(() => {
    if (cerrado || pausa || reducido) return;
    const t = setTimeout(() => setI((n) => (n + 1) % ANUNCIOS.length), DURACION_MS);
    return () => clearTimeout(t);
  }, [i, cerrado, pausa, reducido]);

  if (cerrado) return null;
  const { titulo, texto, Icono } = ANUNCIOS[i];
  const siguiente = () => setI((n) => (n + 1) % ANUNCIOS.length);
  const cerrar = () => {
    setCerrado(true);
    try {
      sessionStorage.setItem(CLAVE_CERRADO, "1");
    } catch {
      /* sin almacenamiento */
    }
  };

  return (
    <section
      aria-label="Cómo funciona"
      onMouseEnter={() => setPausa(true)}
      onMouseLeave={() => setPausa(false)}
      onFocus={() => setPausa(true)}
      onBlur={() => setPausa(false)}
      className="fixed bottom-5 left-16 z-30 hidden animate-aparecer md:block"
    >
      {/* Lectores de pantalla: los cuatro anuncios completos, sin esperar a que roten. */}
      <ol className="sr-only">
        {ANUNCIOS.map((a) => (
          <li key={a.titulo}>
            {a.titulo} {a.texto}
          </li>
        ))}
      </ol>
      <div className="flex items-center gap-1 rounded-full bg-white/90 p-1.5 shadow-flotante ring-1 ring-black/5 backdrop-blur-md">
        <button
          type="button"
          onClick={siguiente}
          aria-label="Ver el siguiente paso de cómo funciona"
          className="group flex w-[16.5rem] items-center gap-3 rounded-full py-0.5 pl-0.5 pr-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600"
        >
          <span aria-hidden="true" className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-marca-50 text-marca-700">
            <svg viewBox="0 0 40 40" className="absolute inset-0 h-full w-full -rotate-90">
              <circle cx="20" cy="20" r="17" fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="2.5" />
              {!reducido && (
                <circle
                  key={i}
                  cx="20"
                  cy="20"
                  r="17"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeDasharray={LARGO_ANILLO}
                  className={`animate-anillo ${pausa ? "[animation-play-state:paused]" : ""}`}
                  style={{ ["--largo" as string]: LARGO_ANILLO }}
                />
              )}
            </svg>
            <Icono className="relative h-[1.15rem] w-[1.15rem]" />
          </span>
          <span aria-hidden="true" key={i} className="block min-w-0 animate-aparecer motion-reduce:animate-none">
            <span className="block truncate text-sm font-bold leading-tight text-tinta">{titulo}</span>
            <span className="block truncate text-xs leading-snug text-tinta-suave">{texto}</span>
          </span>
        </button>
        <button
          type="button"
          onClick={cerrar}
          aria-label="Cerrar el anuncio de cómo funciona"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-tinta-suave transition-colors hover:bg-crema-100 hover:text-tinta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600"
        >
          <IconoCerrar className="h-4 w-4" />
        </button>
      </div>
    </section>
  );
}
