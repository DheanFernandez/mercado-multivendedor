"use client";

import Link from "next/link";
import { useState } from "react";
import { Aviso, Cargando, Contenedor, Paginacion, claseBoton } from "@/components/comun";
import { Acceso } from "@/components/panel/Acceso";
import { InsigniaPedido } from "@/components/pedidos/PedidoVista";
import { listarMisPedidos } from "@/lib/api";
import { precioTexto } from "@/lib/formato";
import { useCarga } from "@/lib/hooks";
import { fechaPedido } from "@/lib/pedidos";

/** Estados en los que el pedido ya no requiere nada del comprador. */
const TERMINADOS = new Set(["ENTREGADO", "CANCELADO", "EXPIRADO"]);

/** Historial del comprador, del más reciente al más antiguo: los pedidos en curso, destacados; los terminados, compactos. */
export default function PaginaMisPedidos() {
  return (
    <Acceso roles={["CLIENTE"]} titulo="Mis pedidos">
      {() => <Lista />}
    </Acceso>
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
        <div className="rounded-3xl bg-crema-100 px-6 py-12 text-center">
          <p className="text-tinta-media">Aún no tiene pedidos.</p>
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
                    <h2 id="t-en-curso" className="mb-3 text-lg font-bold tracking-[-0.01em] text-tinta">En curso</h2>
                    <ul className="grid gap-3 sm:grid-cols-2">
                      {activos.map((p) => (
                        <li key={p.id}>
                          <Link
                            href={`/pedidos/${p.id}`}
                            className="flex h-full flex-col gap-4 rounded-2xl bg-white p-5 shadow-tarjeta ring-1 ring-crema-200 transition-[transform,box-shadow] duration-150 ease-[var(--ease-salida)] hover:shadow-flotante active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 motion-reduce:active:scale-100"
                          >
                            <span className="flex items-start justify-between gap-3">
                              <span className="min-w-0">
                                <span className="block whitespace-nowrap font-mono text-xl font-bold tracking-wide text-tinta">{p.codigo}</span>
                                <span className="mt-0.5 block text-sm text-tinta-suave">
                                  {fechaPedido(p.creadoEn)} · {p.puestos} {p.puestos === 1 ? "puesto" : "puestos"}
                                </span>
                              </span>
                              <span className="shrink-0 whitespace-nowrap"><InsigniaPedido estado={p.estadoGeneral} /></span>
                            </span>
                            <span className="mt-auto flex items-end justify-between gap-3 border-t border-crema-200 pt-3">
                              <span className="text-sm text-tinta-media">{p.estadoGeneral === "MIXTO" ? "Total del pedido" : "A pagar al recoger"}</span>
                              <span className="text-xl font-bold tabular-nums tracking-tight text-tinta">{precioTexto(p.total)}</span>
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {terminados.length > 0 && (
                  <section aria-labelledby="t-anteriores">
                    <h2 id="t-anteriores" className="mb-2 text-lg font-bold tracking-[-0.01em] text-tinta">Anteriores</h2>
                    <ul className="divide-y divide-crema-200 rounded-2xl bg-crema-50 ring-1 ring-crema-200">
                      {terminados.map((p) => (
                        <li key={p.id}>
                          <Link
                            href={`/pedidos/${p.id}`}
                            className="grid grid-cols-[1fr_auto] items-center gap-x-4 px-4 py-3 transition-colors duration-150 hover:bg-crema-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-marca-600 sm:px-5"
                          >
                            <span className="min-w-0 sm:flex sm:items-baseline sm:gap-3">
                              <span className="block font-mono font-semibold tracking-wide text-tinta-media">{p.codigo}</span>
                              <span className="block text-sm text-tinta-suave">{fechaPedido(p.creadoEn)}</span>
                            </span>
                            <span className="flex flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                              <span className="whitespace-nowrap"><InsigniaPedido estado={p.estadoGeneral} /></span>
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
