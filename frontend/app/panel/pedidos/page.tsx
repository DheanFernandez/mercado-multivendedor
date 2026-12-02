"use client";

import { useState } from "react";
import { Aviso, Cargando, Contenedor, Paginacion, claseBoton } from "@/components/comun";
import { Acceso } from "@/components/panel/Acceso";
import type { Miga } from "@/components/NavegacionRuta";
import { InsigniaPedido } from "@/components/pedidos/PedidoVista";
import { ErrorApi, cambiarEstadoPedidoPuesto, listarPedidosRecibidos } from "@/lib/api";
import { precioTexto, unidadCorta } from "@/lib/formato";
import { useCarga } from "@/lib/hooks";
import { rutaPanel } from "@/lib/panel";
import { type Accion, accionesDelPuesto, fechaPedido } from "@/lib/pedidos";
import type { Perfil, SubpedidoRecibido } from "@/lib/tipos";

const RUTA: Miga[] = [{ texto: "Pedidos" }];

const FILTROS = [
  { valor: "ACTIVOS", texto: "Por atender" },
  { valor: "ENTREGADO", texto: "Entregados" },
  { valor: "CANCELADO", texto: "Cancelados" },
  { valor: "EXPIRADO", texto: "Vencidos" },
  { valor: "", texto: "Todos" },
] as const;

/**
 * Pedidos recibidos por los puestos de la cuenta. Cada tarjeta es SOLO la parte de este puesto (el servidor nunca envía la
 * de otros). El cliente se identifica por el código del pedido. ENTREGADO = entregado y cobrado aquí (pago presencial).
 */
export default function PanelPedidos() {
  return (
    <Acceso roles={["COMERCIANTE", "TRABAJADOR_PUESTO", "ADMINISTRADOR"]} titulo="Pedidos" ruta={RUTA}>
      {(perfil) => <Pedidos perfil={perfil} />}
    </Acceso>
  );
}

function Pedidos({ perfil }: { perfil: Perfil }) {
  const [filtro, setFiltro] = useState<string>("ACTIVOS");
  const [pagina, setPagina] = useState(1);
  const carga = useCarga(`recibidos|${filtro}|${pagina}`, () => listarPedidosRecibidos({ estado: filtro || undefined, pagina, limite: 20 }));
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);

  return (
    <Contenedor titulo="Pedidos del puesto" ruta={rutaPanel(perfil.rol, RUTA)}>
      <p className="mb-5 max-w-2xl text-sm text-tinta-media">
        {perfil.rol === "ADMINISTRADOR"
          ? "Consulta de los pedidos de todos los puestos. Cada puesto gestiona los suyos."
          : "Prepare cada pedido, avise cuando esté listo y regístrelo como entregado al cobrar en el puesto. El cliente muestra el código del pedido. Por atender empieza por el que espera desde antes."}
      </p>
      <div role="group" aria-label="Filtrar pedidos" className="mb-5 flex flex-wrap gap-2">
        {FILTROS.map((f) => (
          <button
            key={f.valor}
            type="button"
            aria-pressed={filtro === f.valor}
            onClick={() => { setFiltro(f.valor); setPagina(1); setAviso(null); }}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 ${
              filtro === f.valor ? "bg-tinta text-white" : "bg-crema-100 text-tinta-media hover:bg-crema-200"
            }`}
          >
            {f.texto}
          </button>
        ))}
      </div>
      {aviso && <div className="mb-4"><Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso></div>}
      {carga.cargando && <Cargando texto="Cargando pedidos…" />}
      {carga.error && <Aviso tipo="error">{carga.error}</Aviso>}
      {carga.datos && carga.datos.total === 0 && (
        <p className="rounded-2xl bg-crema-100 px-5 py-10 text-center text-sm text-tinta-suave">
          {filtro === "ACTIVOS" ? "No hay pedidos por atender. Los nuevos aparecerán aquí." : "No hay pedidos en esta lista."}
        </p>
      )}
      {carga.datos && carga.datos.total > 0 && (
        <>
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {carga.datos.datos.map((s) => (
              <li key={s.id}>
                <Tarjeta s={s} perfil={perfil} alTerminar={(texto, ok) => { setAviso({ tipo: ok ? "ok" : "error", texto }); carga.recargar(); }} />
              </li>
            ))}
          </ul>
          <Paginacion pagina={pagina} totalPaginas={carga.datos.totalPaginas} alCambiar={setPagina} />
        </>
      )}
    </Contenedor>
  );
}

function Tarjeta({ s, perfil, alTerminar }: { s: SubpedidoRecibido; perfil: Perfil; alTerminar: (texto: string, ok: boolean) => void }) {
  const [pendiente, setPendiente] = useState<Accion | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const acciones = accionesDelPuesto(s.estado, perfil.rol, s.subtotal, s.pago);

  async function ejecutar(a: Accion) {
    setOcupado(true);
    try {
      await cambiarEstadoPedidoPuesto(s.id, a.estado);
      alTerminar(
        a.estado === "ENTREGADO"
          ? s.pago === "PAGADO_EN_LINEA"
            ? `Pedido ${s.pedido.codigo} entregado (ya estaba pagado con Mercado Pago).`
            : `Pedido ${s.pedido.codigo} entregado y cobrado (${precioTexto(s.subtotal)}).`
          : a.estado === "CANCELADO"
            ? `Pedido ${s.pedido.codigo} cancelado: el stock volvió al puesto.`
            : `Pedido ${s.pedido.codigo} actualizado.`,
        true,
      );
    } catch (e) {
      alTerminar(e instanceof ErrorApi ? e.message : "No se pudo actualizar el pedido.", false);
    } finally {
      setOcupado(false);
      setPendiente(null);
    }
  }

  return (
    <article aria-label={`Pedido ${s.pedido.codigo}`} className="flex h-full flex-col rounded-2xl bg-white p-4 shadow-tarjeta ring-1 ring-crema-200 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-mono text-xl font-bold tracking-wide text-tinta">{s.pedido.codigo}</p>
          <p className="text-xs text-tinta-suave">
            {s.puesto.codigo} · Recoger antes del {fechaPedido(s.pedido.recogerAntesDe)}
          </p>
        </div>
        <InsigniaPedido estado={s.estado} />
      </div>
      <ul className="mt-3 flex-1 divide-y divide-crema-200 text-sm">
        {s.lineas.map((l) => (
          <li key={`${l.productoId}-${l.regalo ? "r" : "c"}`} className="flex justify-between gap-3 py-1.5">
            <span className="text-tinta">
              <span className="font-semibold tabular-nums">{l.cantidad} {unidadCorta(l.unidadVenta)}</span> {l.nombre}
              {l.regalo && <span className="ml-2 rounded-full bg-marca-600 px-2 py-0.5 text-xs font-bold text-white">Regalo: entregar sin cobrar</span>}
              {l.promocion && !l.regalo && <span className="ml-2 text-xs font-medium text-marca-800">{l.promocion}</span>}
            </span>
            <span className="shrink-0 tabular-nums text-tinta-media">{l.regalo ? "Gratis" : precioTexto(l.subtotal)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 flex justify-between border-t border-crema-200 pt-3 text-sm font-semibold text-tinta">
        {
          {
            COBRADO_EN_PUESTO: "Cobrado",
            SIN_COBRO: "Sin cobro",
            PENDIENTE_EN_PUESTO: "A cobrar al entregar",
            PAGADO_EN_LINEA: "Pagado en línea: no cobrar",
            REEMBOLSO_EN_LINEA: "Se devuelve al cliente",
          }[s.pago]
        }
        <span className="tabular-nums">{precioTexto(s.subtotal)}</span>
      </p>
      {acciones.length > 0 && (
        <div className="mt-4">
          {pendiente ? (
            <div role="group" aria-label="Confirmar" className={`space-y-2 rounded-xl p-3 ${pendiente.peligro ? "bg-red-50" : "bg-marca-50"}`}>
              <p className="text-sm font-medium text-tinta">{pendiente.confirmar}</p>
              <div className="flex gap-2">
                <button type="button" className={claseBoton(pendiente.peligro ? "peligro" : "primario")} disabled={ocupado} onClick={() => void ejecutar(pendiente)}>
                  {ocupado ? "Guardando…" : "Confirmar"}
                </button>
                <button type="button" className={claseBoton("secundario")} disabled={ocupado} onClick={() => setPendiente(null)}>
                  Volver
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {acciones.map((a) => (
                <button
                  key={a.estado}
                  type="button"
                  disabled={ocupado}
                  onClick={() => (a.confirmar ? setPendiente(a) : void ejecutar(a))}
                  className={`${claseBoton(a.peligro ? "secundario" : "primario")} transition-transform duration-150 active:scale-[0.97] ${a.peligro ? "text-red-700" : ""}`}
                >
                  {ocupado && !a.peligro ? "Guardando…" : a.texto}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
