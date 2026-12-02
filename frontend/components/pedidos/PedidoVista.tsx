"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Aviso, claseBoton } from "@/components/comun";
import { IconoTienda } from "@/components/iconos";
import { PanelPagoEnLinea, usePagoEnLinea } from "@/components/pedidos/PagoEnLinea";
import { ErrorApi, cancelarPedido, obtenerPedido } from "@/lib/api";
import { precioTexto, unidadCorta } from "@/lib/formato";
import { useCarga } from "@/lib/hooks";
import { CLASES_TONO, ESTADO_PEDIDO, PAGO, PASOS, clienteCancelable, fechaPedido, pasoAlcanzado } from "@/lib/pedidos";
import type { EstadoGeneral, Pedido, Subpedido } from "@/lib/tipos";

export function InsigniaPedido({ estado }: { estado: EstadoGeneral }) {
  const e = ESTADO_PEDIDO[estado];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${CLASES_TONO[e.tono]}`}>{e.texto}</span>;
}

/** Avance de la parte de un puesto en 4 pasos. Los estados finales sin entrega se muestran aparte. */
function Avance({ s }: { s: Subpedido }) {
  if (s.estado === "CANCELADO" || s.estado === "EXPIRADO") {
    return <p className="text-sm text-tinta-suave">{s.estado === "CANCELADO" ? "Esta parte se canceló; el stock volvió al puesto." : "Venció el plazo para recoger; el stock volvió al puesto."}</p>;
  }
  const alcanzado = pasoAlcanzado(s.estado);
  return (
    <ol className="grid grid-cols-4 gap-1.5" aria-label={`Avance: ${ESTADO_PEDIDO[s.estado].texto}`}>
      {PASOS.map((p, i) => (
        <li key={p.estado} aria-current={i === alcanzado ? "step" : undefined} className="min-w-0">
          <span aria-hidden="true" className={`block h-1.5 rounded-full ${i <= alcanzado ? "bg-marca-600" : "bg-crema-200"}`} />
          <span className={`mt-1.5 block truncate text-[0.72rem] ${i === alcanzado ? "font-bold text-tinta" : "text-tinta-suave"}`}>{p.texto}</span>
        </li>
      ))}
    </ol>
  );
}

/** Ticket del pedido: lo que el cliente muestra en cada puesto. Es el elemento principal de la pantalla. */
function Ticket({ pedido, nuevo, prueba }: { pedido: Pedido; nuevo: boolean; prueba: boolean }) {
  const enLinea = pedido.metodoPago === "MERCADO_PAGO";
  return (
    <section
      aria-label="Código del pedido"
      className={`relative overflow-hidden rounded-3xl bg-tinta text-white shadow-flotante ${nuevo ? "animate-aparecer motion-reduce:animate-none" : ""}`}
    >
      <div className="px-6 pb-5 pt-6 sm:px-8">
        <p className="text-sm text-white/70">Muestre este código en cada puesto</p>
        {/* El código nunca se parte: es lo que el cliente dicta en el puesto. */}
        <p className="mt-1 whitespace-nowrap font-mono text-[2rem] font-bold leading-tight tracking-[0.06em]">{pedido.codigo}</p>
        <p className="mt-3 text-sm text-white/80">
          Recójalo antes del <strong className="font-semibold text-white">{fechaPedido(pedido.recogerAntesDe)}</strong>
        </p>
      </div>
      {/* Línea de corte del ticket */}
      <div aria-hidden="true" className="relative mx-6 border-t-2 border-dashed border-white/25 sm:mx-8">
        <span className="absolute -left-9 -top-3 h-6 w-6 rounded-full bg-white sm:-left-11" />
        <span className="absolute -right-9 -top-3 h-6 w-6 rounded-full bg-white sm:-right-11" />
      </div>
      <div className="space-y-3 px-6 pb-6 pt-4 sm:px-8">
        {enLinea ? (
          <p className="text-sm text-white/80">
            Pagado con Mercado Pago
            <span className="block text-xs text-white/60">{prueba ? "Modo de prueba: no se cobró dinero real" : "Los puestos no le cobran al recoger"}</span>
          </p>
        ) : (
          <p className="text-sm text-white/80">
            Pago presencial
            <span className="block text-xs text-white/60">Se paga a cada puesto al recoger</span>
          </p>
        )}
        <p className="flex items-baseline justify-between gap-3">
          <span className="text-sm text-white/70">{enLinea ? (prueba ? "Total (pago de prueba)" : "Total pagado") : "Total a pagar"}</span>
          <span className="text-2xl font-extrabold tabular-nums">{precioTexto(pedido.total)}</span>
        </p>
      </div>
    </section>
  );
}

export function PedidoVista({ id, nuevo, retornoPago = false, errorPago = null }: { id: string; nuevo: boolean; retornoPago?: boolean; errorPago?: string | null }) {
  const carga = useCarga(`pedido-${id}`, () => obtenerPedido(id));
  const [actual, setActual] = useState<Pedido | null>(null);
  // Cuando el pago cambia de estado, el pedido también (PAGO_APROBADO, devoluciones): se vuelve a leer del servidor.
  const recargar = useCallback(() => {
    obtenerPedido(id).then(setActual, () => undefined);
  }, [id]);
  const pagoEnLinea = usePagoEnLinea(id, retornoPago, recargar);
  const [confirmarCancelacion, setConfirmarCancelacion] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const pedido = actual ?? carga.datos;

  async function cancelar() {
    setCancelando(true);
    setAviso(null);
    try {
      setActual(await cancelarPedido(id));
      setAviso({ tipo: "ok", texto: "Cancelamos la parte de los puestos que aún no la preparaban. Ese stock volvió a cada puesto." });
    } catch (e) {
      setAviso({ tipo: "error", texto: e instanceof ErrorApi ? e.message : "No se pudo cancelar el pedido." });
    } finally {
      setCancelando(false);
      setConfirmarCancelacion(false);
    }
  }

  if (carga.cargando && !pedido) return <p role="status" className="py-10 text-center text-sm text-tinta-suave">Cargando pedido…</p>;
  if (!pedido) return <Aviso tipo="error">{carga.error ?? "No se pudo cargar el pedido."}</Aviso>;

  const cancelable = clienteCancelable(pedido.subpedidos.map((s) => s.estado));
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <div className="space-y-4 lg:sticky lg:top-20">
        {nuevo && (
          <p role="status" className="rounded-2xl bg-marca-50 px-4 py-3 text-sm text-marca-800 ring-1 ring-marca-100">
            <strong className="font-semibold">Pedido registrado.</strong> Todavía no está pagado:{" "}
            {pagoEnLinea.disponible ? "puede pagarlo con Mercado Pago (modo de prueba) o a cada puesto al recoger." : "pagará a cada puesto al recoger."}
          </p>
        )}
        <Ticket pedido={pedido} nuevo={nuevo} prueba={pagoEnLinea.pago?.entorno !== "PRODUCCION"} />
        <PanelPagoEnLinea pedido={pedido} estado={pagoEnLinea} errorInicial={errorPago} />
        <p className="text-sm text-tinta-suave">Realizado el {fechaPedido(pedido.creadoEn)}</p>
        {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
        {cancelable &&
          (confirmarCancelacion ? (
            <div role="group" aria-label="Confirmar cancelación" className="space-y-2 rounded-2xl bg-red-50 p-4">
              <p className="text-sm font-medium text-red-900">¿Cancelar las partes que aún no se preparan?</p>
              <div className="flex gap-2">
                <button type="button" className={claseBoton("peligro")} disabled={cancelando} onClick={() => void cancelar()}>
                  {cancelando ? "Cancelando…" : "Sí, cancelar"}
                </button>
                <button type="button" className={claseBoton("secundario")} disabled={cancelando} onClick={() => setConfirmarCancelacion(false)}>
                  No
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="text-sm font-semibold text-red-700 underline-offset-4 hover:underline" onClick={() => setConfirmarCancelacion(true)}>
              Cancelar pedido
            </button>
          ))}
      </div>

      <section aria-labelledby="t-puestos" className="space-y-4">
        <h2 id="t-puestos" className="text-base font-bold text-tinta">
          Lo que prepara cada puesto
        </h2>
        {pedido.subpedidos.map((s) => (
          <article key={s.id} aria-label={`Puesto ${s.puesto.codigo}`} className="rounded-2xl bg-white p-4 shadow-tarjeta ring-1 ring-crema-200 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 font-semibold text-tinta">
                <IconoTienda className="h-4 w-4 text-marca-700" />
                {s.puesto.codigo} · {s.puesto.nombre}
              </h3>
              <InsigniaPedido estado={s.estado} />
            </div>
            <div className="mt-4">
              <Avance s={s} />
            </div>
            <ul className="mt-4 divide-y divide-crema-200 text-sm">
              {s.lineas.map((l) => (
                <li key={`${l.productoId}-${l.regalo ? "r" : "c"}`} className="flex items-baseline justify-between gap-3 py-2">
                  <span className="text-tinta-media">
                    <span className="font-medium text-tinta">
                      {l.nombre}
                      {l.regalo && <span className="ml-2 rounded-full bg-marca-600 px-2 py-0.5 text-xs font-bold text-white">Regalo</span>}
                    </span>
                    <span className="block text-xs">
                      {l.cantidad} {unidadCorta(l.unidadVenta)} ×{" "}
                      {l.precioLista && <s className="mr-1">{precioTexto(l.precioLista)}</s>}
                      {l.regalo ? "gratis" : precioTexto(l.precioUnitario)}
                    </span>
                    {l.promocion && <span className="block text-xs font-medium text-marca-800">{l.promocion}</span>}
                  </span>
                  <span className="shrink-0 tabular-nums text-tinta">{l.regalo ? "Gratis" : precioTexto(l.subtotal)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 flex flex-wrap justify-between gap-2 border-t border-crema-200 pt-3 text-sm">
              <span className="text-tinta-suave">{PAGO[s.pago]}</span>
              <span className="font-semibold tabular-nums text-tinta">{precioTexto(s.subtotal)}</span>
            </p>
          </article>
        ))}
        <Link href="/pedidos" className={claseBoton("secundario")}>
          Ver todos mis pedidos
        </Link>
      </section>
    </div>
  );
}
