"use client";

import { type FormEvent, useState } from "react";
import { Aviso, claseBoton, clasesCampo } from "@/components/comun";
import { consultarInventario, listarMovimientos, registrarMovimiento } from "@/lib/api";
import { mensajeError, useCarga } from "@/lib/hooks";
import type { ExistenciasProducto, TipoMovimiento, TipoMovimientoManual } from "@/lib/tipos";

const TIPOS: { valor: TipoMovimientoManual; texto: string; ayuda: string }[] = [
  { valor: "INGRESO", texto: "Ingreso", ayuda: "Mercadería que llega al puesto. Suma unidades." },
  { valor: "DEVOLUCION", texto: "Devolución", ayuda: "Unidades que vuelven al stock. Suma unidades." },
  { valor: "AJUSTE", texto: "Ajuste", ayuda: "Corrección por conteo, merma o pérdida. Use un número negativo para restar; el motivo es obligatorio." },
];

const NOMBRE_TIPO: Record<TipoMovimiento, string> = {
  INGRESO: "Ingreso",
  DEVOLUCION: "Devolución",
  AJUSTE: "Ajuste",
  VENTA: "Venta",
  RESERVA: "Reserva",
  LIBERACION: "Reserva liberada",
};

const fecha = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeStyle: "short" });

/**
 * Inventario de un producto (HU14, HU15; backend `modules/inventory`). El comerciante titular registra ingresos,
 * devoluciones y ajustes; el administrador solo consulta. El servidor valida la cantidad, el motivo y la propiedad: la
 * interfaz no recalcula existencias, muestra las que devuelve la API tras cada movimiento.
 */
export function InventarioProducto({ productoId, soloLectura }: { productoId: string; soloLectura: boolean }) {
  const existencias = useCarga(`inv-${productoId}`, () => consultarInventario(productoId));
  const movimientos = useCarga(`mov-${productoId}`, () => listarMovimientos(productoId, { limite: 10 }));
  const [actual, setActual] = useState<ExistenciasProducto | null>(null);
  const [tipo, setTipo] = useState<TipoMovimientoManual>("INGRESO");
  const [cantidad, setCantidad] = useState("");
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);

  const e = actual ?? existencias.datos;
  const ayuda = TIPOS.find((t) => t.valor === tipo)?.ayuda;

  async function enviar(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (enviando) return;
    const n = Number(cantidad);
    if (!Number.isInteger(n) || n === 0 || (tipo !== "AJUSTE" && n < 0)) {
      setAviso({ tipo: "error", texto: tipo === "AJUSTE" ? "Indique un número entero distinto de cero." : "Indique un número entero mayor que cero." });
      return;
    }
    if (tipo === "AJUSTE" && !motivo.trim()) {
      setAviso({ tipo: "error", texto: "Un ajuste requiere indicar el motivo." });
      return;
    }
    setEnviando(true);
    setAviso(null);
    try {
      const r = await registrarMovimiento(productoId, { tipo, cantidad: n, motivo: motivo.trim() || undefined });
      setActual(r);
      setCantidad("");
      setMotivo("");
      setAviso({ tipo: "ok", texto: `Movimiento registrado. Disponible ahora: ${r.stockDisponible}.` });
      movimientos.recargar();
    } catch (err) {
      setAviso({ tipo: "error", texto: mensajeError(err) });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section aria-labelledby="titulo-inventario" className="space-y-5">
      <div>
        <h2 id="titulo-inventario" className="text-lg font-bold tracking-tight text-tinta">
          Inventario
        </h2>
        <p className="text-sm text-tinta-suave">Los clientes solo pueden agregar al carrito las unidades disponibles.</p>
      </div>

      {existencias.error ? (
        <Aviso tipo="error">{existencias.error}</Aviso>
      ) : (
        <dl className="grid grid-cols-3 gap-2 sm:gap-3" aria-busy={!e}>
          {[
            ["Disponible", e?.stockDisponible, true],
            ["En el puesto", e?.stockFisico, false],
            ["Reservado", e?.stockReservado, false],
          ].map(([rotulo, valor, destacado]) => (
            <div key={String(rotulo)} className={`rounded-2xl p-3 sm:p-4 ${destacado ? "bg-marca-100" : "bg-crema-100"}`}>
              <dt className="text-xs font-medium text-tinta-suave sm:text-sm">{rotulo}</dt>
              <dd className={`mt-1 text-2xl font-extrabold tabular-nums ${destacado ? "text-marca-800" : "text-tinta"}`}>
                {valor === undefined ? <span aria-hidden="true" className="inline-block h-7 w-10 animate-pulse rounded bg-crema-200" /> : String(valor)}
                {valor === undefined && <span className="sr-only">Cargando</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {!soloLectura && (
        <form onSubmit={enviar} noValidate className="space-y-3 rounded-2xl bg-crema-100 p-4">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
            <label className="block text-sm font-medium text-tinta-media">
              Tipo de movimiento
              <select value={tipo} onChange={(x) => setTipo(x.target.value as TipoMovimientoManual)} disabled={enviando} className={clasesCampo}>
                {TIPOS.map((t) => (
                  <option key={t.valor} value={t.valor}>
                    {t.texto}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium text-tinta-media">
              Cantidad
              <input
                value={cantidad}
                onChange={(x) => setCantidad(x.target.value)}
                inputMode="numeric"
                autoComplete="off"
                placeholder={tipo === "AJUSTE" ? "-3" : "10"}
                disabled={enviando}
                className={clasesCampo}
              />
            </label>
          </div>
          <p className="text-xs text-tinta-suave">{ayuda}</p>
          <label className="block text-sm font-medium text-tinta-media">
            Motivo {tipo === "AJUSTE" ? "(obligatorio)" : "(opcional)"}
            <input value={motivo} onChange={(x) => setMotivo(x.target.value)} maxLength={200} disabled={enviando} className={clasesCampo} />
          </label>
          <button type="submit" disabled={enviando} className={`${claseBoton("primario")} w-full sm:w-auto`}>
            {enviando ? "Registrando…" : "Registrar movimiento"}
          </button>
          {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
        </form>
      )}

      <div>
        <h3 className="mb-2 text-sm font-semibold text-tinta">Últimos movimientos</h3>
        {movimientos.error ? (
          <Aviso tipo="error">{movimientos.error}</Aviso>
        ) : !movimientos.datos ? (
          <p role="status" className="text-sm text-tinta-suave">
            Cargando movimientos…
          </p>
        ) : movimientos.datos.datos.length === 0 ? (
          <p className="rounded-2xl bg-crema-100 p-4 text-sm text-tinta-suave">Todavía no hay movimientos. Registre un ingreso para empezar a vender este producto.</p>
        ) : (
          <ul className="divide-y divide-crema-200 overflow-hidden rounded-2xl bg-crema-100">
            {movimientos.datos.datos.map((m) => {
              const variacion = m.variacionFisica !== 0 ? m.variacionFisica : m.variacionReservada;
              return (
                <li key={m.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                  <span className={`w-14 shrink-0 text-right font-bold tabular-nums ${variacion > 0 ? "text-marca-700" : variacion < 0 ? "text-red-700" : "text-tinta-suave"}`}>
                    {variacion > 0 ? `+${variacion}` : variacion}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-tinta">{NOMBRE_TIPO[m.tipo] ?? m.tipo}</span>
                    {m.motivo && <span className="block truncate text-xs text-tinta-suave">{m.motivo}</span>}
                  </span>
                  <span className="shrink-0 text-right text-xs text-tinta-suave">
                    <span className="block">Quedan {m.stockFisicoDespues - m.stockReservadoDespues}</span>
                    <time dateTime={m.creadoEn}>{fecha.format(new Date(m.creadoEn))}</time>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
