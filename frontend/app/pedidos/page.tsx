"use client";

import Link from "next/link";
import { useState } from "react";
import { Aviso, Cargando, Contenedor, Paginacion, claseBoton } from "@/components/comun";
import { IconoCaja, IconoFlechaDerecha, IconoTienda } from "@/components/iconos";
import { Acceso } from "@/components/panel/Acceso";
import { InsigniaPedido } from "@/components/pedidos/PedidoVista";
import { listarMisPedidos } from "@/lib/api";
import { precioTexto } from "@/lib/formato";
import { useCarga } from "@/lib/hooks";
import { PASOS, fechaPedido, pasoAlcanzado } from "@/lib/pedidos";
import type { EstadoGeneral, ResumenPedido } from "@/lib/tipos";

/** Estados en los que el pedido ya no requiere nada del comprador. */
const TERMINADOS = new Set(["ENTREGADO", "CANCELADO", "EXPIRADO"]);

/**
 * Historial del comprador, del más reciente al más antiguo: los pedidos en curso, destacados y con su avance; los
 * terminados, compactos. El resumen del listado solo trae el estado general (no el de cada puesto): el avance por puesto se
 * ve al abrir el pedido, así que aquí «Varios estados» no inventa un paso.
 */
export default function PaginaMisPedidos() {
  return (
    <Acceso roles={["CLIENTE"]} titulo="Mis pedidos">
      {() => <Lista />}
    </Acceso>
  );
}

/** Paso del recojo que corresponde al estado general (`-1` si no es un estado con avance: mixto, cancelado, vencido). */
const pasoDe = (e: EstadoGeneral) => (e === "MIXTO" || e === "CANCELADO" || e === "EXPIRADO" ? -1 : pasoAlcanzado(e));

function Progreso({ estado }: { estado: EstadoGeneral }) {
  const paso = pasoDe(estado);
  if (paso < 0) {
    return (
      <p className="flex items-center gap-2 text-sm text-tinta-media">
        <span aria-hidden="true" className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-100 text-amber-900">
          <IconoTienda className="h-3.5 w-3.5" />
        </span>
        Cada puesto avanza a su ritmo. Abra el pedido para ver el estado de cada uno.
      </p>
    );
  }
  return (
    <ol className="grid grid-cols-4 gap-1.5" aria-label={`Avance del pedido: ${PASOS[paso].texto}`}>
      {PASOS.map((p, i) => (
        <li key={p.estado} aria-current={i === paso ? "step" : undefined} className="min-w-0">
          <span aria-hidden="true" className={`block h-1.5 rounded-full ${i <= paso ? "bg-marca-600" : "bg-crema-200"}`} />
          <span className={`mt-1.5 block truncate text-[0.72rem] ${i === paso ? "font-bold text-tinta" : "text-tinta-suave"}`}>{p.texto}</span>
        </li>
      ))}
    </ol>
  );
}

function PedidoEnCurso({ p }: { p: ResumenPedido }) {
  const listo = p.estadoGeneral === "LISTO_PARA_RETIRO";
  return (
    <Link
      href={`/pedidos/${p.id}`}
      className={`group flex h-full flex-col gap-4 rounded-[1.5rem] bg-white p-5 shadow-tarjeta ring-1 transition-[transform,box-shadow] duration-150 ease-[var(--ease-salida)] hover:shadow-flotante active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 motion-reduce:active:scale-100 ${
        listo ? "ring-marca-500" : "ring-crema-200"
      }`}
    >
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-[0.7rem] font-bold uppercase tracking-[0.08em] text-tinta-suave">Pedido</span>
          {/* El código nunca se parte: es lo que el cliente dicta en el puesto. */}
          <span className="block whitespace-nowrap font-mono text-xl font-bold tracking-wide text-tinta">{p.codigo}</span>
        </span>
        <span className="shrink-0 whitespace-nowrap">
          <InsigniaPedido estado={p.estadoGeneral} />
        </span>
      </span>
      <Progreso estado={p.estadoGeneral} />
      <span className="mt-auto flex items-end justify-between gap-3 border-t border-crema-200 pt-3">
        <span className="min-w-0 text-sm text-tinta-suave">
          <span className="flex items-center gap-1.5">
            <IconoTienda className="h-3.5 w-3.5 shrink-0 text-marca-600" />
            {p.puestos} {p.puestos === 1 ? "puesto" : "puestos"}
          </span>
          <span className="mt-0.5 block">{fechaPedido(p.creadoEn)}</span>
        </span>
        <span className="text-right">
          <span className="block text-[0.7rem] text-tinta-suave">{p.estadoGeneral === "MIXTO" ? "Total del pedido" : "A pagar al recoger"}</span>
          <span className="block text-xl font-extrabold tabular-nums tracking-tight text-tinta">{precioTexto(p.total)}</span>
        </span>
      </span>
      <span className="-mb-1 flex items-center justify-end gap-1 text-xs font-bold text-marca-700">
        Ver pedido
        <IconoFlechaDerecha className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
      </span>
    </Link>
  );
}

function Lista() {
  const [pagina, setPagina] = useState(1);
  const carga = useCarga(`mis-pedidos-${pagina}`, () => listarMisPedidos({ pagina, limite: 10 }));
  return (
    <Contenedor titulo="Mis pedidos" descripcion="Muestre el código del pedido en cada puesto al recoger. El pago se hace en el puesto.">
      {carga.cargando && <Cargando />}
      {carga.error && <Aviso tipo="error">{carga.error}</Aviso>}
      {carga.datos && carga.datos.total === 0 && (
        <div className="flex flex-col items-center rounded-[1.75rem] bg-crema-100 px-6 py-14 text-center">
          <span aria-hidden="true" className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-marca-700 shadow-sm">
            <IconoCaja className="h-7 w-7" />
          </span>
          <p className="text-lg font-bold text-tinta">Aún no tiene pedidos</p>
          <p className="mt-1 max-w-sm text-sm text-tinta-suave">Cuando confirme un carrito, aquí verá el código para recoger en cada puesto.</p>
          <Link href="/catalogo" className={`${claseBoton("primario")} mt-5`}>
            Ver el catálogo
          </Link>
        </div>
      )}
      {carga.datos && carga.datos.total > 0 && (
        <>
          {/* En curso primero y destacados; los terminados, como lista compacta debajo (dentro de esta página). */}
          {(() => {
            const activos = carga.datos.datos.filter((p) => !TERMINADOS.has(p.estadoGeneral));
            const terminados = carga.datos.datos.filter((p) => TERMINADOS.has(p.estadoGeneral));
            return (
              <div className="space-y-10">
                {activos.length > 0 && (
                  <section aria-labelledby="t-en-curso">
                    <h2 id="t-en-curso" className="mb-3 flex items-center gap-2 text-lg font-bold tracking-[-0.01em] text-tinta">
                      <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-marca-500" />
                      En curso
                      <span className="rounded-full bg-marca-100 px-2 py-0.5 text-xs font-bold text-marca-800">{activos.length}</span>
                    </h2>
                    <ul className="grid gap-4 sm:grid-cols-2">
                      {activos.map((p) => (
                        <li key={p.id}>
                          <PedidoEnCurso p={p} />
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {terminados.length > 0 && (
                  <section aria-labelledby="t-anteriores">
                    <h2 id="t-anteriores" className="mb-2 flex items-center gap-2 text-lg font-bold tracking-[-0.01em] text-tinta-media">
                      <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-crema-400" />
                      Anteriores
                    </h2>
                    <ul className="divide-y divide-crema-200 overflow-hidden rounded-2xl bg-crema-50 ring-1 ring-crema-200">
                      {terminados.map((p) => (
                        <li key={p.id}>
                          <Link
                            href={`/pedidos/${p.id}`}
                            className="grid grid-cols-[1fr_auto] items-center gap-x-4 px-4 py-3 transition-colors duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-marca-600 sm:px-5"
                          >
                            <span className="min-w-0 sm:flex sm:items-baseline sm:gap-3">
                              <span className="block font-mono font-semibold tracking-wide text-tinta-media">{p.codigo}</span>
                              <span className="block text-sm text-tinta-suave">{fechaPedido(p.creadoEn)}</span>
                            </span>
                            <span className="flex flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                              <span className="whitespace-nowrap">
                                <InsigniaPedido estado={p.estadoGeneral} />
                              </span>
                              <span className="text-right font-semibold tabular-nums text-tinta-media sm:w-20">{precioTexto(p.total)}</span>
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            );
          })()}
          <Paginacion pagina={pagina} totalPaginas={carga.datos.totalPaginas} alCambiar={setPagina} />
        </>
      )}
    </Contenedor>
  );
}
