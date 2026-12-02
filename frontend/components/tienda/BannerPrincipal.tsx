"use client";

import Image from "next/image";
import { type CSSProperties, type KeyboardEvent, type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import { IconoFlechaDerecha } from "@/components/iconos";

export interface CreditoMedio {
  autor: string;
  licencia: string;
  /** Página de origen (licencia CC BY: autor, licencia y enlace). */
  url: string;
}

/** Medio sin licencia verificada: se muestra este aviso en lugar de un autor (nunca se inventa uno). */
export interface CreditoPendiente {
  pendiente: string;
}

/**
 * Punto de enfoque (`object-position`) por tamaño de pantalla. El marco es apaisado y algunas fotos son verticales: el
 * enfoque elige la franja con los productos principales; la imagen nunca se deforma.
 */
export interface Encuadre {
  movil: string;
  escritorio: string;
}

export interface FuenteVideo {
  src: string;
  /** Tipo MIME con códec: el navegador elige la primera fuente que puede reproducir. */
  type: string;
}

/** Imagen fija, o video sin sonido con su póster (fotograma de respaldo). `alt` describe la escena, no el mensaje. */
export type MedioBanner =
  | { tipo: "imagen"; src: string; alt: string; credito: CreditoMedio | CreditoPendiente; encuadre?: Encuadre }
  | { tipo: "video"; fuentes: FuenteVideo[]; poster: string; alt: string; credito: CreditoMedio | CreditoPendiente; encuadre?: Encuadre };

export interface MensajeBanner {
  titulo: string;
  texto: string;
  medio: MedioBanner;
}

/** Tiempo de una imagen fija (entre 5 y 7 s). */
export const DURACION_IMAGEN_MS = 6000;
/** Si el video no empieza a reproducirse en este tiempo, se muestra su póster como imagen. */
export const ESPERA_VIDEO_MS = 3500;
/** Si un video ya iniciado se queda esperando datos este tiempo, también se pasa a su póster. */
export const ESPERA_ATASCO_MS = 4000;
export const FUNDIDO_MS = 700;
const UMBRAL_GESTO_PX = 48;

interface ConexionRed {
  saveData?: boolean;
  effectiveType?: string;
  downlink?: number;
  addEventListener?: (t: string, f: () => void) => void;
  removeEventListener?: (t: string, f: () => void) => void;
}

/** Conexión lenta o ahorro de datos activado: no se descarga el video, solo su póster. */
export function esConexionLenta(c: ConexionRed | undefined): boolean {
  if (!c) return false;
  return c.saveData === true || /^(slow-2g|2g|3g)$/.test(c.effectiveType ?? "") || (typeof c.downlink === "number" && c.downlink > 0 && c.downlink < 1.2);
}

interface Entorno {
  /** Ya se comprobaron las preferencias del dispositivo (hasta entonces no se monta ningún video). */
  listo: boolean;
  reducido: boolean;
  lenta: boolean;
}

/**
 * Preferencias del dispositivo: movimiento reducido y conexión lenta o ahorro de datos. Se leen en el cliente tras montar (no
 * en el servidor) y el video NO se monta hasta tenerlas: así una conexión lenta nunca llega a empezar la descarga.
 */
function useEntorno(): Entorno {
  const [entorno, setEntorno] = useState<Entorno>({ listo: false, reducido: false, lenta: false });
  useEffect(() => {
    const mq = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    const c = (navigator as Navigator & { connection?: ConexionRed }).connection;
    const actualizar = () => setEntorno({ listo: true, reducido: !!mq?.matches, lenta: esConexionLenta(c) });
    actualizar();
    mq?.addEventListener?.("change", actualizar);
    c?.addEventListener?.("change", actualizar);
    return () => {
      mq?.removeEventListener?.("change", actualizar);
      c?.removeEventListener?.("change", actualizar);
    };
  }, []);
  return entorno;
}

function usePestanaVisible() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const f = () => setVisible(document.visibilityState !== "hidden");
    f();
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, []);
  return visible;
}

const reloj = (s: number) => (Number.isFinite(s) && s > 0 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00");

const claseFlecha =
  "absolute top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-marca-800 opacity-0 shadow-md transition-[opacity,transform] duration-200 hover:bg-white active:scale-95 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white group-hover/carrusel:opacity-100 sm:flex";

/**
 * Carrusel principal del inicio (spec 007; WCAG 2.2.2): mensajes editoriales con video o imagen, sin precios, descuentos ni
 * campañas inventadas.
 * - Reproducción automática. Los videos van SIN sonido y avanzan al terminar; las imágenes fijas duran 6 s.
 * - Transición con fundido (solo `opacity`).
 * - Se detiene con el botón «Pausar», mientras el puntero o el foco están dentro, durante un gesto y con la pestaña oculta.
 * - Respaldo a imagen (el póster del video) si el video tarda en empezar, se atasca o falla, si la conexión es lenta o hay
 *   ahorro de datos, y con «reducir movimiento» (que además nunca avanza solo).
 * - Flechas, indicadores, gestos táctiles y teclado (← →). Altura fija: sin saltos de diseño.
 */
export function BannerPrincipal({ mensajes, variante = "tarjeta" }: { mensajes: MensajeBanner[]; variante?: "tarjeta" | "fondo" }) {
  // «fondo»: el carrusel llena todo el contenedor padre (que debe ser `relative`) y el contenido de la página va encima.
  const fondo = variante === "fondo";
  const total = mensajes.length;
  const [actual, setActual] = useState(0);
  const [previo, setPrevio] = useState<number | null>(null);
  const [pausadoUsuario, setPausadoUsuario] = useState(false);
  const [interaccion, setInteraccion] = useState(false);
  const [fallos, setFallos] = useState<number[]>([]);
  const [reproduciendo, setReproduciendo] = useState(false);
  const [tiempo, setTiempo] = useState({ t: 0, d: 0 });
  const { listo, reducido, lenta } = useEntorno();
  const visible = usePestanaVisible();
  const gesto = useRef<{ x: number; y: number; id: number; horizontal?: boolean; dx: number } | null>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const atasco = useRef<ReturnType<typeof setTimeout> | null>(null);

  const usaVideo = (i: number) => listo && mensajes[i]?.medio.tipo === "video" && !lenta && !reducido && !fallos.includes(i);
  const enVideo = usaVideo(actual);
  const automatico = total > 0 && listo && !pausadoUsuario && !interaccion && !reducido && visible;

  const ir = useCallback(
    (i: number) => {
      const destino = ((i % total) + total) % total;
      if (destino === actual) return;
      setPrevio(actual);
      setActual(destino);
      setReproduciendo(false);
      setTiempo({ t: 0, d: 0 });
    },
    [actual, total],
  );
  const marcarFallo = useCallback((i: number) => {
    setFallos((f) => (f.includes(i) ? f : [...f, i]));
    setReproduciendo(false);
  }, []);
  const limpiarAtasco = () => {
    if (atasco.current) clearTimeout(atasco.current);
    atasco.current = null;
  };

  // La diapositiva anterior sigue montada mientras dura el fundido.
  useEffect(() => {
    if (previo === null) return;
    const t = setTimeout(() => setPrevio(null), FUNDIDO_MS + 100);
    return () => clearTimeout(t);
  }, [previo, actual]);

  // Imagen fija (o póster de respaldo): avanza sola tras 6 s. El video avanza al terminar (`onEnded`).
  useEffect(() => {
    if (!automatico || total < 2 || enVideo) return;
    const t = setTimeout(() => ir(actual + 1), DURACION_IMAGEN_MS);
    return () => clearTimeout(t);
  }, [automatico, total, enVideo, actual, ir]);

  // Respaldo: el video no llegó a reproducirse a tiempo.
  useEffect(() => {
    if (!enVideo || !automatico || reproduciendo) return;
    const t = setTimeout(() => marcarFallo(actual), ESPERA_VIDEO_MS);
    return () => clearTimeout(t);
  }, [enVideo, automatico, reproduciendo, actual, marcarFallo]);

  // Reproduce o pausa el video de la diapositiva activa según el estado del carrusel.
  useEffect(() => {
    const v = video.current;
    if (!enVideo || !v) return;
    if (automatico) void Promise.resolve(v.play()).catch(() => marcarFallo(actual));
    else v.pause();
  }, [enVideo, automatico, actual, marcarFallo]);
  useEffect(() => limpiarAtasco, []);

  if (total === 0) return null;

  function alPresionar(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" || total < 2) return;
    gesto.current = { x: e.clientX, y: e.clientY, id: e.pointerId, dx: 0 };
    setInteraccion(true);
  }
  function alMover(e: PointerEvent<HTMLDivElement>) {
    const g = gesto.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (g.horizontal === undefined && Math.abs(dx) + Math.abs(dy) > 8) g.horizontal = Math.abs(dx) > Math.abs(dy);
    g.dx = dx;
  }
  function alSoltar(e: PointerEvent<HTMLDivElement>) {
    const g = gesto.current;
    if (!g || g.id !== e.pointerId) return;
    if (g.horizontal && Math.abs(g.dx) > UMBRAL_GESTO_PX) ir(actual + (g.dx < 0 ? 1 : -1));
    gesto.current = null;
    setInteraccion(false);
  }
  function alTeclear(e: KeyboardEvent<HTMLElement>) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    ir(actual + (e.key === "ArrowRight" ? 1 : -1));
  }

  const progresoVideo = tiempo.d > 0 ? Math.min(1, tiempo.t / tiempo.d) : 0;

  const puntos = !fondo && total > 1 && (
    <div className="mt-2 flex items-center justify-center">
      {mensajes.map((d, i) => (
        <button
          key={d.titulo}
          type="button"
          onClick={() => ir(i)}
          aria-label={`Mostrar mensaje ${i + 1} de ${total}`}
          aria-current={i === actual ? "true" : undefined}
          className="group/punto flex h-6 w-6 items-center justify-center focus-visible:outline-none"
        >
          <span
            aria-hidden="true"
            className={`block h-2 w-2 rounded-full transition-[background-color,transform] duration-300 group-focus-visible/punto:outline group-focus-visible/punto:outline-2 group-focus-visible/punto:outline-offset-2 group-focus-visible/punto:outline-marca-700 ${
              i === actual ? "scale-110 bg-marca-700" : "bg-crema-400 group-hover/punto:bg-marca-400"
            }`}
          />
        </button>
      ))}
    </div>
  );

  /**
   * Controles de la variante «fondo» (tarjeta del hero): flechas laterales de cristal (desde `sm`; en móvil se desliza con el
   * dedo), y abajo a la derecha los indicadores y el botón de pausa. Un anillo alrededor de la pausa muestra el tiempo que
   * falta para el siguiente mensaje (o el avance del video).
   */
  const claseFlechaLateral =
    "absolute top-1/2 z-20 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white ring-1 ring-white/35 backdrop-blur-sm transition-[background-color,transform] duration-150 ease-[var(--ease-salida)] hover:bg-black/55 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white motion-reduce:active:scale-100 sm:flex";
  const LARGO_ANILLO = 2 * Math.PI * 20;
  const controlesFondo = fondo && total > 1 && (
    <>
      <button type="button" onClick={() => ir(actual - 1)} aria-label="Mensaje anterior" className={`${claseFlechaLateral} left-4`}>
        <IconoFlechaDerecha className="h-5 w-5 rotate-180" />
      </button>
      <button type="button" onClick={() => ir(actual + 1)} aria-label="Mensaje siguiente" className={`${claseFlechaLateral} right-4`}>
        <IconoFlechaDerecha className="h-5 w-5" />
      </button>
      <div className="absolute bottom-12 right-4 z-20 flex items-center gap-1 rounded-full bg-black/30 py-1 pl-3 pr-1 backdrop-blur-md sm:bottom-5 sm:right-6">
        <div className="flex items-center">
          {mensajes.map((d, i) => {
            const activo = i === actual;
            return (
              <button
                key={d.titulo}
                type="button"
                onClick={() => ir(i)}
                aria-label={`Mostrar mensaje ${i + 1} de ${total}`}
                aria-current={activo ? "true" : undefined}
                className="group/punto flex h-9 w-5 items-center justify-center focus-visible:outline-none"
              >
                <span
                  aria-hidden="true"
                  className={`block rounded-full transition-[background-color,transform] duration-200 group-focus-visible/punto:outline group-focus-visible/punto:outline-2 group-focus-visible/punto:outline-offset-2 group-focus-visible/punto:outline-white ${
                    activo ? "h-2.5 w-2.5 bg-marca-500" : "h-2 w-2 bg-white/80 group-hover/punto:bg-white"
                  }`}
                />
              </button>
            );
          })}
        </div>
        {!reducido && (
          <button
            type="button"
            onClick={() => setPausadoUsuario((p) => !p)}
            aria-label={pausadoUsuario ? "Reanudar el carrusel" : "Pausar el carrusel"}
            aria-pressed={pausadoUsuario}
            className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/45 text-white transition-[background-color,transform] duration-150 hover:bg-black/65 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white motion-reduce:active:scale-100"
          >
            <svg aria-hidden="true" viewBox="0 0 44 44" className="absolute inset-0 h-full w-full -rotate-90">
              <circle cx="22" cy="22" r="20" fill="none" stroke="white" strokeOpacity="0.2" strokeWidth="2" />
              {enVideo ? (
                <circle cx="22" cy="22" r="20" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeDasharray={LARGO_ANILLO} strokeDashoffset={LARGO_ANILLO * (1 - progresoVideo)} />
              ) : (
                <circle
                  key={`${actual}-${fallos.length}`}
                  cx="22"
                  cy="22"
                  r="20"
                  fill="none"
                  stroke="white"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeDasharray={LARGO_ANILLO}
                  className="animate-anillo"
                  style={{ ["--largo" as string]: LARGO_ANILLO, animationDuration: `${DURACION_IMAGEN_MS}ms`, animationPlayState: automatico ? "running" : "paused" }}
                />
              )}
            </svg>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="relative h-4 w-4" fill="currentColor">
              {pausadoUsuario ? <path d="M8 5.5v13l10.5-6.5z" /> : <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />}
            </svg>
          </button>
        )}
        {reducido && <span className="w-2" />}
      </div>
    </>
  );

  return (
    <section
      aria-roledescription="carrusel"
      aria-label="Mensajes del mercado"
      onKeyDown={alTeclear}
      onMouseEnter={() => setInteraccion(true)}
      onMouseLeave={() => setInteraccion(false)}
      onFocus={() => setInteraccion(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setInteraccion(false)}
      className={fondo ? "group/carrusel absolute inset-0" : "group/carrusel"}
    >
      <div
        onPointerDown={alPresionar}
        onPointerMove={alMover}
        onPointerUp={alSoltar}
        onPointerCancel={alSoltar}
        aria-live={automatico ? "off" : "polite"}
        className={`relative isolate touch-pan-y select-none overflow-hidden bg-tinta text-white ${fondo ? "h-full w-full" : "h-[15rem] rounded-3xl shadow-flotante sm:h-[20rem] lg:h-[16.5rem]"}`}
      >
        {mensajes.map((d, i) => {
          const activa = i === actual;
          const montada = activa || i === previo;
          const conVideo = d.medio.tipo === "video" && montada && usaVideo(i);
          const imagen = d.medio.tipo === "video" ? d.medio.poster : d.medio.src;
          return (
            <div
              key={d.titulo}
              role="group"
              aria-roledescription="diapositiva"
              aria-label={`${i + 1} de ${total}`}
              aria-hidden={!activa}
              inert={!activa}
              className={`absolute inset-0 transition-opacity ease-out motion-reduce:transition-none ${activa ? "z-10 opacity-100" : "z-0 opacity-0"}`}
              style={{ transitionDuration: `${FUNDIDO_MS}ms` }}
            >
              {/* Zoom muy lento (solo transform) que acompaña al fundido; se desactiva con «reducir movimiento». */}
              <div
                className={`absolute inset-0 ${fondo ? `transition-transform ease-out motion-reduce:scale-100 motion-reduce:transition-none ${activa ? "scale-100" : "scale-[1.05]"}` : ""}`}
                style={fondo ? { transitionDuration: "8000ms" } : undefined}
              >
              <Image
                src={imagen}
                alt={d.medio.alt}
                fill
                priority={i === 0}
                sizes={fondo ? "100vw" : "(min-width: 1280px) 720px, (min-width: 1024px) 55vw, 100vw"}
                draggable={false}
                className={d.medio.encuadre ? "object-cover [object-position:var(--pm)] sm:[object-position:var(--pd)]" : "object-cover"}
                style={d.medio.encuadre ? ({ "--pm": d.medio.encuadre.movil, "--pd": d.medio.encuadre.escritorio } as CSSProperties) : undefined}
              />
              {conVideo && d.medio.tipo === "video" && (
                <video
                  ref={activa ? video : undefined}
                  poster={d.medio.poster}
                  muted
                  playsInline
                  preload="auto"
                  disablePictureInPicture
                  aria-hidden="true"
                  tabIndex={-1}
                  onPlaying={() => {
                    limpiarAtasco();
                    if (activa) setReproduciendo(true);
                  }}
                  onTimeUpdate={(e) => {
                    limpiarAtasco();
                    if (activa) setTiempo({ t: e.currentTarget.currentTime, d: e.currentTarget.duration });
                  }}
                  onWaiting={() => {
                    if (!activa) return;
                    limpiarAtasco();
                    atasco.current = setTimeout(() => marcarFallo(i), ESPERA_ATASCO_MS);
                  }}
                  onError={() => marcarFallo(i)}
                  onEnded={() => {
                    if (activa && total > 1) ir(i + 1);
                  }}
                  className={`absolute inset-0 h-full w-full ${d.medio.encuadre ? "object-cover [object-position:var(--pm)] sm:[object-position:var(--pd)]" : "object-cover"}`}
                  style={d.medio.encuadre ? ({ "--pm": d.medio.encuadre.movil, "--pd": d.medio.encuadre.escritorio } as CSSProperties) : undefined}
                >
                  {d.medio.fuentes.map((f) => (
                    <source key={f.src} src={f.src} type={f.type} />
                  ))}
                </video>
              )}
              </div>
              {/* Degradado para que el texto blanco tenga contraste suficiente sobre cualquier toma. En «fondo» es HORIZONTAL: oscuro a la
                  izquierda (titular), progresivo hacia el centro y casi transparente a la derecha, para que los colores naturales de la
                  fotografía se luzcan. En pantallas estrechas el texto ocupa casi todo el ancho: el degradado es más suave y diagonal. */}
              <div
                aria-hidden="true"
                className={
                  fondo
                    ? "absolute inset-0 bg-[linear-gradient(105deg,rgb(6_32_20/0.82)_0%,rgb(6_32_20/0.68)_55%,rgb(6_32_20/0.4)_100%)] lg:bg-[linear-gradient(90deg,rgb(6_32_20/0.84)_0%,rgb(6_32_20/0.74)_22%,rgb(6_32_20/0.55)_40%,rgb(6_32_20/0.2)_58%,rgb(6_32_20/0.04)_76%,rgb(6_32_20/0)_100%)]"
                    : "absolute inset-0 bg-[linear-gradient(180deg,rgb(14_28_20/0.2)_0%,rgb(14_28_20/0)_20%,rgb(14_28_20/0.52)_48%,rgb(14_28_20/0.9)_100%)]"
                }
              />
              {fondo && <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/30 to-transparent" />}
              {fondo ? (
                <>
                  {/* El nombre y el texto del escenario quedan para lectores de pantalla: a la vista solo va el titular de la página. */}
                  {activa ? <h2 className="sr-only">{d.titulo}</h2> : <p className="sr-only">{d.titulo}</p>}
                  <p className="sr-only">{d.texto}</p>
                  <p className="absolute bottom-3 left-5 right-5 w-fit max-w-[calc(100%-2.5rem)] truncate rounded-full bg-black/30 px-2.5 py-1 text-[0.65rem] text-white/85 backdrop-blur-sm sm:bottom-4 sm:left-[5.5rem] sm:right-auto sm:max-w-[calc(100%-15rem)] lg:left-[6.5rem]">
                    {"pendiente" in d.medio.credito ? (
                      d.medio.credito.pendiente
                    ) : (
                      <>
                        {d.medio.tipo === "video" ? "Video ilustrativo" : "Foto ilustrativa"}:{" "}
                        <a href={d.medio.credito.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-white">
                          {d.medio.credito.autor}, {d.medio.credito.licencia}
                        </a>
                      </>
                    )}
                  </p>
                </>
              ) : (
                <>
                  <div className="absolute inset-x-0 bottom-9 px-5 [text-shadow:0_1px_14px_rgb(0_0_0/0.5)] sm:px-7">
                    {activa ? (
                      <h2 className="text-balance text-xl font-extrabold leading-tight tracking-[-0.02em] sm:text-[1.7rem]">{d.titulo}</h2>
                    ) : (
                      <p className="text-balance text-xl font-extrabold leading-tight tracking-[-0.02em] sm:text-[1.7rem]">{d.titulo}</p>
                    )}
                    <p className="mt-1 line-clamp-2 max-w-md text-[0.85rem] leading-snug text-white sm:text-sm">{d.texto}</p>
                  </div>
                  <p className="absolute right-3 top-3 max-w-[85%] truncate rounded-full bg-black/55 px-2.5 py-1 text-right text-[0.65rem] text-white backdrop-blur-sm">
                    {"pendiente" in d.medio.credito ? (
                      d.medio.credito.pendiente
                    ) : (
                      <>
                        {d.medio.tipo === "video" ? "Video ilustrativo" : "Foto ilustrativa"}:{" "}
                        <a href={d.medio.credito.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-white">
                          {d.medio.credito.autor}, {d.medio.credito.licencia}
                        </a>
                      </>
                    )}
                  </p>
                </>
              )}
            </div>
          );
        })}

        {/* Controles al pie, como en un reproductor: pausa, avance y tiempo (solo con video). */}
        {controlesFondo}
        {!fondo && (
        <div className="absolute inset-x-0 bottom-0 z-20 flex h-9 items-center gap-2 px-3 sm:px-5">
          {!reducido && total > 1 && (
            <button
              type="button"
              onClick={() => setPausadoUsuario((p) => !p)}
              aria-label={pausadoUsuario ? "Reanudar el carrusel" : "Pausar el carrusel"}
              aria-pressed={pausadoUsuario}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                {pausadoUsuario ? <path d="M8 5.5v13l10.5-6.5z" /> : <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />}
              </svg>
            </button>
          )}
          {!reducido && (
            <>
              <span aria-hidden="true" className="relative h-1 flex-1 overflow-hidden rounded-full bg-white/30">
                {enVideo ? (
                  <span className="absolute inset-0 origin-left rounded-full bg-white" style={{ transform: `scaleX(${progresoVideo})` }} />
                ) : (
                  <span
                    key={`${actual}-${fallos.length}`}
                    className="absolute inset-0 origin-left rounded-full bg-white animate-progreso-carrusel"
                    style={{ animationDuration: `${DURACION_IMAGEN_MS}ms`, animationPlayState: automatico ? "running" : "paused" }}
                  />
                )}
              </span>
              {enVideo && (
                <span aria-hidden="true" className="shrink-0 text-[0.7rem] tabular-nums text-white/90">
                  {reloj(tiempo.t)} / {reloj(tiempo.d || 0)}
                </span>
              )}
            </>
          )}
        </div>
        )}

        {total > 1 && !fondo && (
          <>
            <button type="button" onClick={() => ir(actual - 1)} aria-label="Mensaje anterior" className={`${claseFlecha} left-3`}>
              <IconoFlechaDerecha className="h-5 w-5 rotate-180" />
            </button>
            <button type="button" onClick={() => ir(actual + 1)} aria-label="Mensaje siguiente" className={`${claseFlecha} right-3`}>
              <IconoFlechaDerecha className="h-5 w-5" />
            </button>
          </>
        )}
      </div>

      {!fondo && puntos}
    </section>
  );
}
