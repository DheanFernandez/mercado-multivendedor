import Link from "next/link";
import { Fragment } from "react";
import { IconoFlechaIzquierda } from "@/components/iconos";

/**
 * Un tramo de la ruta. Todos menos el último llevan `href` (rutas explícitas, nunca `router.back()`: al abrir una URL
 * directamente o recargar no hay «pantalla anterior» fiable). `volver` es el texto del botón cuando el tramo es el destino
 * del regreso y debe decir otra cosa que su rótulo en las migas (p. ej. «Productos» en la miga, «Mis productos» en el botón).
 */
export interface Miga {
  texto: string;
  href?: string;
  volver?: string;
}

/**
 * Botón de regreso + migas de navegación de las pantallas interiores (panel del comerciante, administración, detalle de
 * pedido). El botón lleva al tramo inmediatamente anterior; las migas permiten saltar a cualquier tramo previo. Solo son
 * enlaces a rutas fijas: la autorización la sigue aplicando el backend en cada petición.
 *
 * - Escritorio: flecha + «Volver a …» y, a su lado, las migas.
 * - Móvil: flecha + el destino en breve («Mi puesto»); el nombre accesible sigue siendo «Volver a Mi puesto». Las migas se
 *   ocultan para no desbordar la pantalla. El área de toque mide 44 px de alto.
 * - Es un enlace discreto (texto verde sobre fondo transparente): no compite con los botones de acción de la página.
 */
export function NavegacionRuta({ ruta, className = "" }: { ruta?: Miga[]; className?: string }) {
  if (!ruta || ruta.length < 2) return null;
  const padre = ruta[ruta.length - 2]!;
  if (!padre.href) return null;
  return (
    <div className={`mb-3 flex min-w-0 items-center gap-1 sm:mb-4 sm:gap-3 ${className}`}>
      <Link
        href={padre.href}
        className="group -ml-2.5 inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full py-1.5 pl-2.5 pr-3.5 text-sm font-semibold text-marca-700 transition-[background-color,color,transform] duration-150 ease-[var(--ease-salida)] hover:bg-marca-50 hover:text-marca-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 active:scale-[0.97] motion-reduce:active:scale-100"
      >
        <IconoFlechaIzquierda className="h-4 w-4 transition-transform duration-150 group-hover:-translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0" />
        <span>
          <span className="sr-only sm:not-sr-only">Volver a</span> {padre.volver ?? padre.texto}
        </span>
      </Link>
      <nav aria-label="Ruta de navegación" className="hidden min-w-0 border-l border-crema-300 pl-3 sm:block">
        <ol className="flex min-w-0 items-center gap-1.5 text-sm text-tinta-suave">
          {ruta.map((m, i) => {
            const ultima = i === ruta.length - 1;
            return (
              <Fragment key={`${i}-${m.texto}`}>
                {i > 0 && (
                  <li aria-hidden="true" className="shrink-0 text-crema-400">
                    /
                  </li>
                )}
                <li className={ultima ? "min-w-0 truncate font-medium text-tinta" : "shrink-0"} {...(ultima ? { "aria-current": "page" as const } : {})}>
                  {m.href && !ultima ? (
                    <Link href={m.href} className="rounded font-medium text-tinta-media underline-offset-4 hover:text-marca-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600">
                      {m.texto}
                    </Link>
                  ) : (
                    m.texto
                  )}
                </li>
              </Fragment>
            );
          })}
        </ol>
      </nav>
    </div>
  );
}
