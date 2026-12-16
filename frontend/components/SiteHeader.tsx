"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, Suspense, useEffect, useState } from "react";
import { IconoBolsa, IconoCuadricula, IconoEtiqueta, IconoInicio, IconoPanelLateral, IconoTienda, IconoUsuario, LogoMercado } from "@/components/iconos";
import { obtenerCarrito, obtenerPerfil } from "@/lib/api";
import { reiniciarContador, useContadorCarrito } from "@/lib/contadorCarrito";
import { alternarPanel, usePanelCategorias } from "@/lib/panelCategorias";
import { supabase } from "@/lib/supabase";
import type { Rol } from "@/lib/tipos";

/** `undefined`: aún se resuelve; `null`: visitante; `{ rol }`: sesión con el rol leído del backend (PostgreSQL). */
type SesionEncabezado = { rol: Rol } | null | undefined;

interface Destino {
  href: string;
  texto: string;
  icono: (p: { className?: string }) => ReactNode;
  /** El carrito del cliente se destaca en el centro de la barra inferior (CA-UI-03). */
  central?: boolean;
}

/**
 * Encabezado y barra inferior móvil (spec 004, E4; CA-UI-02, CA-UI-03). El rol solo decide qué enlaces se muestran: el
 * backend autoriza cada operación. «Carrito» solo aparece para clientes (spec 002, CA-F12).
 */
export function SiteHeader() {
  const sesion = useSesionEncabezado();
  useCargarContador(sesion);
  return (
    <>
      <AvisoContador />
      <header className="material-cabecera sticky top-0 z-30 font-sans">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:h-[4.5rem]">
          <Marca />
          <nav aria-label="Principal" className="hidden shrink-0 items-center gap-0.5 md:flex lg:gap-1">
            <Suspense fallback={<EnlacesPrincipales sesion={sesion} ruta={null} />}>
              <ConRuta>{(ruta) => <EnlacesPrincipales sesion={sesion} ruta={ruta} />}</ConRuta>
            </Suspense>
          </nav>
        </div>
      </header>
      <Suspense fallback={<BarraInferior sesion={sesion} ruta={null} />}>
        <ConRuta>{(ruta) => <BarraInferior sesion={sesion} ruta={ruta} />}</ConRuta>
      </Suspense>
    </>
  );
}

/**
 * Lee la ruta actual. Con `cacheComponents`, `usePathname` puede suspender al prerenderizar rutas dinámicas: por eso se
 * usa dentro de `<Suspense>`, cuyo fallback muestra los mismos enlaces sin marcar el activo.
 */
function ConRuta({ children }: { children: (ruta: string | null) => ReactNode }) {
  return <>{children(usePathname())}</>;
}

const esActual = (ruta: string | null, href: string) => !!ruta && (href === "/" ? ruta === "/" : ruta === href || ruta.startsWith(`${href}/`));

function useSesionEncabezado(): SesionEncabezado {
  const [sesion, setSesion] = useState<SesionEncabezado>(undefined);
  useEffect(() => {
    let activo = true;
    let cliente: ReturnType<typeof supabase>;
    try {
      cliente = supabase();
    } catch {
      void Promise.resolve().then(() => activo && setSesion(null)); // Supabase sin configurar
      return () => {
        activo = false;
      };
    }
    const resolver = async (hay: boolean) => {
      if (!hay) return activo && setSesion(null);
      try {
        const perfil = await obtenerPerfil();
        if (activo) setSesion({ rol: perfil.rol });
      } catch {
        if (activo) setSesion(null);
      }
    };
    void cliente.auth.getSession().then(({ data }) => resolver(!!data.session));
    const { data } = cliente.auth.onAuthStateChange((_e, s) => void resolver(!!s));
    return () => {
      activo = false;
      data.subscription.unsubscribe();
    };
  }, []);
  return sesion;
}

// ───── Contador del carrito (notificación sobre el icono) ─────

/**
 * Insignia roja con el total de artículos del carrito, como una notificación: aparece con un rebote y una onda cada vez que
 * el total sube (`pulso` cambia la `key`, que reinicia la animación). Es decorativa: el total se anuncia por `AvisoContador`.
 * Con «reducir movimiento» la animación se desactiva (reglas globales) y la insignia solo cambia de número.
 */
function InsigniaCarrito({ className = "" }: { className?: string }) {
  const { cantidad, pulso } = useContadorCarrito();
  if (!cantidad) return null;
  return (
    <span aria-hidden="true" data-insignia-carrito className={`pointer-events-none absolute z-10 ${className}`}>
      <span key={`onda-${pulso}`} className="absolute inset-0 rounded-full bg-red-500 motion-safe:animate-onda" />
      <span
        key={`n-${pulso}`}
        className="relative flex h-[1.15rem] min-w-[1.15rem] items-center justify-center rounded-full bg-red-600 px-1 text-[0.66rem] font-extrabold leading-none text-white shadow-sm ring-2 ring-white motion-safe:animate-notificar"
      >
        {cantidad > 99 ? "99+" : cantidad}
      </span>
    </span>
  );
}

/** Anuncia a lectores de pantalla el total del carrito cuando cambia (la insignia visible es decorativa). */
function AvisoContador() {
  const { cantidad } = useContadorCarrito();
  return (
    <p role="status" className="sr-only">
      {cantidad ? `${cantidad} ${cantidad === 1 ? "producto" : "productos"} en el carrito` : ""}
    </p>
  );
}

/** Cliente con sesión: consulta el carrito una vez para conocer el total; al cerrar sesión, lo olvida. */
function useCargarContador(sesion: SesionEncabezado) {
  const esCliente = sesion?.rol === "CLIENTE";
  useEffect(() => {
    if (esCliente) void obtenerCarrito().catch(() => undefined); // publica el total; un fallo solo deja el icono sin insignia
    else if (sesion !== undefined) reiniciarContador();
  }, [esCliente, sesion]);
}

// ───── Encabezado (escritorio) ─────

const claseEnlace =
  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-2 text-sm font-semibold lg:px-3.5 text-tinta-media transition-colors hover:bg-white/80 hover:text-tinta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 aria-[current=page]:bg-white aria-[current=page]:text-marca-700 aria-[current=page]:shadow-sm";

function EnlacesPrincipales({ sesion, ruta }: { sesion: SesionEncabezado; ruta: string | null }) {
  const enlace = (href: string, texto: ReactNode) => (
    <Link href={href} className={claseEnlace} aria-current={esActual(ruta, href) ? "page" : undefined}>
      {texto}
    </Link>
  );
  return (
    <>
      {/* El logotipo controla el panel de categorías en el catálogo: el inicio tiene su propio enlace (CA-CAT-18). */}
      {enlace("/", "Inicio")}
      {enlace("/catalogo", "Catálogo")}
      {enlace("/ofertas", "Ofertas")}
      {sesion?.rol === "CLIENTE" &&
        enlace(
          "/carrito",
          <>
            <span className="relative inline-flex">
              <IconoBolsa className="h-4 w-4" />
              <InsigniaCarrito className="-right-2.5 -top-2.5" />
            </span>
            Carrito
          </>,
        )}
      {sesion?.rol === "CLIENTE" && enlace("/pedidos", "Mis pedidos")}
      {sesion?.rol === "COMERCIANTE" && enlace("/panel", "Mi puesto")}
      {sesion?.rol === "TRABAJADOR_PUESTO" && enlace("/panel/inventario", "Inventario")}
      {sesion?.rol === "ADMINISTRADOR" && (
        <>
          {enlace("/panel", "Administración")}
          {enlace("/panel/productos", "Productos")}
        </>
      )}
      {sesion ? (
        enlace("/cuenta", "Mi cuenta")
      ) : sesion === null ? (
        <>
          {enlace("/login", "Ingresar")}
          <Link
            href="/registro"
            className="ml-1 whitespace-nowrap rounded-xl bg-marca-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-marca-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 focus-visible:ring-offset-2"
          >
            Crear cuenta
          </Link>
        </>
      ) : null}
    </>
  );
}

// ───── Barra inferior (móvil) ─────

function destinosInferiores(sesion: SesionEncabezado): Destino[] {
  const inicio: Destino = { href: "/", texto: "Inicio", icono: IconoInicio };
  const catalogo: Destino = { href: "/catalogo", texto: "Catálogo", icono: IconoCuadricula };
  const ofertas: Destino = { href: "/ofertas", texto: "Ofertas", icono: IconoEtiqueta };
  const cuenta: Destino = { href: "/cuenta", texto: "Mi cuenta", icono: IconoUsuario };
  if (sesion === undefined) return [inicio, catalogo, ofertas];
  if (sesion === null) return [inicio, catalogo, ofertas, { href: "/login", texto: "Ingresar", icono: IconoUsuario }];
  if (sesion.rol === "CLIENTE") return [inicio, catalogo, { href: "/carrito", texto: "Carrito", icono: IconoBolsa, central: true }, ofertas, cuenta];
  if (sesion.rol === "COMERCIANTE") return [inicio, catalogo, ofertas, { href: "/panel", texto: "Mi puesto", icono: IconoTienda }, cuenta];
  if (sesion.rol === "TRABAJADOR_PUESTO") return [inicio, catalogo, ofertas, { href: "/panel/inventario", texto: "Inventario", icono: IconoTienda }, cuenta];
  if (sesion.rol === "ADMINISTRADOR") return [inicio, catalogo, ofertas, { href: "/panel", texto: "Panel", icono: IconoTienda }, cuenta];
  return [inicio, catalogo, ofertas, cuenta];
}

function BarraInferior({ sesion, ruta }: { sesion: SesionEncabezado; ruta: string | null }) {
  return (
    <nav aria-label="Accesos rápidos" className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-30 font-sans md:hidden">
      <ul className="material-flotante flex items-end justify-around rounded-[2rem] px-1.5 pb-2 pt-2 ring-1 ring-black/5">
        {destinosInferiores(sesion).map((d) => {
          const actual = esActual(ruta, d.href);
          const Icono = d.icono;
          return (
            <li key={d.href} className="flex min-w-0 flex-1 justify-center">
              {d.central ? (
                <Link href={d.href} aria-current={actual ? "page" : undefined} className="group -mt-7 flex flex-col items-center gap-1 rounded-2xl px-1 focus-visible:outline-none">
                  <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-marca-500 text-white shadow-lg ring-4 ring-white transition-[background-color,transform] duration-150 ease-[var(--ease-salida)] group-hover:bg-marca-600 group-focus-visible:ring-marca-300 group-active:scale-[0.94] motion-reduce:group-active:scale-100">
                    <Icono className="h-6 w-6" />
                    <InsigniaCarrito className="-right-1 -top-1 scale-110" />
                  </span>
                  <span className={`text-[0.7rem] font-semibold ${actual ? "text-marca-700" : "text-tinta-suave"}`}>{d.texto}</span>
                </Link>
              ) : (
                <Link
                  href={d.href}
                  aria-current={actual ? "page" : undefined}
                  className="flex min-w-0 flex-col items-center gap-1 rounded-2xl px-0.5 py-1 text-[0.7rem] font-medium text-tinta-suave transition-[color,transform] duration-150 ease-[var(--ease-salida)] hover:text-tinta active:scale-[0.96] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 aria-[current=page]:font-bold aria-[current=page]:text-marca-700"
                >
                  <span className={`flex h-8 w-12 items-center justify-center rounded-full transition-colors ${actual ? "bg-marca-500 text-white shadow-sm" : ""}`}>
                    <Icono className="h-[1.3rem] w-[1.3rem]" />
                  </span>
                  <span className="max-w-full truncate">{d.texto}</span>
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

// ───── Marca ─────

/**
 * Logotipo y nombre del mercado (spec 004, E1; CA-CAT-15, CA-CAT-18). Mientras la vista del catálogo tiene su panel
 * montado, la marca es el control que lo oculta o lo muestra (`aria-expanded`, `aria-controls` e indicador). En las demás
 * páginas, y antes de hidratar, es un enlace al inicio. El lema es decorativo (`aria-hidden`).
 */
function Marca() {
  const panel = usePanelCategorias();
  const clases =
    "group -ml-1.5 inline-flex min-w-0 items-center gap-2.5 rounded-2xl py-1 pl-1.5 pr-2.5 text-left text-tinta transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600";
  const contenido = (
    <>
      <LogoMercado className="h-9 w-9 shrink-0 drop-shadow-sm" />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-[1.05rem] font-extrabold leading-tight tracking-tight sm:text-lg">Mercado Multivendedor</span>
        <span aria-hidden="true" className="hidden truncate text-xs font-medium text-tinta-media lg:block">
          Productos frescos del mercado
        </span>
      </span>
    </>
  );
  if (!panel.disponible) {
    return (
      <Link href="/" className={clases}>
        {contenido}
      </Link>
    );
  }
  return (
    <button
      type="button"
      onClick={alternarPanel}
      // El nombre empieza por el texto visible (WCAG 2.5.3); con `aria-label` es idéntico en todos los navegadores.
      aria-label="Mercado Multivendedor: panel de categorías"
      aria-expanded={panel.expandido}
      aria-controls={panel.idControlado}
      title={panel.expandido ? "Ocultar categorías" : "Mostrar categorías"}
      className={`${clases} hover:bg-white/70`}
    >
      {contenido}
      <IconoPanelLateral abierto={panel.expandido} className="h-5 w-5 shrink-0 text-tinta-suave transition-colors group-hover:text-marca-700" />
    </button>
  );
}
