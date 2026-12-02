"use client";

import { type FormEvent, useEffect, useId, useState } from "react";
import { Aviso, claseBoton, clasesCampo } from "@/components/comun";
import { IconoCaja, IconoMas, IconoTienda } from "@/components/iconos";
import { consultarInventario, listarMovimientos, registrarMovimiento } from "@/lib/api";
import { ejemploCantidad, esFraccionable, etiquetaCantidad, formatearCantidad, formatearVariacion, leerCantidad, nombreUnidadPlural, restarCantidades, sumarCantidades } from "@/lib/cantidades";
import { mensajeError, useCarga } from "@/lib/hooks";
import type { ExistenciasProducto, TipoMovimiento, TipoMovimientoManual } from "@/lib/tipos";

/** Lo que el comerciante entiende: agregar mercadería nueva es la operación de todos los días; las otras son excepciones. */
const OPERACIONES: { valor: TipoMovimientoManual; texto: string; ayuda: string; boton: string; motivoEjemplo: string }[] = [
  { valor: "INGRESO", texto: "Agregar mercadería nueva", ayuda: "Mercadería que llega al puesto. Se suma a lo que ya tiene.", boton: "Registrar ingreso", motivoEjemplo: "Compra al proveedor" },
  { valor: "DEVOLUCION", texto: "Registrar una devolución", ayuda: "Un cliente devuelve producto en buen estado. Se suma a lo que ya tiene.", boton: "Registrar devolución", motivoEjemplo: "Devolución de un cliente" },
  { valor: "AJUSTE", texto: "Corregir existencias", ayuda: "Corrija una diferencia de conteo, una merma o una pérdida. El motivo es obligatorio.", boton: "Registrar corrección", motivoEjemplo: "Merma por maduración" },
];

const NOMBRE_TIPO: Record<TipoMovimiento, string> = {
  INGRESO: "Ingreso de mercadería",
  DEVOLUCION: "Devolución",
  AJUSTE: "Corrección de existencias",
  VENTA: "Entregado a un cliente",
  RESERVA: "Reservado para un pedido",
  LIBERACION: "Reserva liberada",
};

/** Motivos que escribe el sistema (cancelaciones y vencimientos de reservas) en lenguaje claro. */
const MOTIVO_SISTEMA: Record<string, string> = {
  CANCELACION: "Pedido cancelado",
  CANCELACION_CLIENTE: "Pedido cancelado por el cliente",
  CANCELACION_PUESTO: "Pedido cancelado por el puesto",
  EXPIRACION: "La reserva venció sin recogerse",
};
const motivoLegible = (m: string) => MOTIVO_SISTEMA[m] ?? m;

const fecha = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeStyle: "short" });

interface Props {
  productoId: string;
  soloLectura: boolean;
  /** Se avisa cada vez que se conocen o cambian las existencias (el resto de la página las usa, p. ej. para «Agotado»). */
  alCambiarExistencias?: (e: ExistenciasProducto) => void;
  /** Identificador de la sección, para que otras partes de la página enlacen a ella. */
  idSeccion?: string;
}

/**
 * Inventario de un producto (HU14, HU15; backend `modules/inventory`). Las cantidades se muestran SIEMPRE con la unidad real
 * del producto (kg, manojos, unidades…) y admiten decimales solo en peso y volumen. El comerciante titular o su personal
 * registran mercadería nueva, devoluciones y correcciones; el administrador solo consulta. El servidor valida la cantidad, el
 * motivo y la propiedad: la interfaz muestra las existencias que devuelve la API tras cada movimiento.
 */
export function InventarioProducto({ productoId, soloLectura, alCambiarExistencias, idSeccion = "inventario" }: Props) {
  const existencias = useCarga(`inv-${productoId}`, () => consultarInventario(productoId));
  const movimientos = useCarga(`mov-${productoId}`, () => listarMovimientos(productoId, { limite: 10 }));
  const [actual, setActual] = useState<ExistenciasProducto | null>(null);
  const [tipo, setTipo] = useState<TipoMovimientoManual>("INGRESO");
  const [restar, setRestar] = useState(true);
  const [cantidad, setCantidad] = useState("");
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const idCantidad = useId();
  const idMotivo = useId();
  const idTipo = useId();

  const e = actual ?? existencias.datos;
  const unidad = e?.unidadVenta;
  const op = OPERACIONES.find((o) => o.valor === tipo)!;
  const plural = nombreUnidadPlural(unidad);

  useEffect(() => {
    if (e) alCambiarExistencias?.(e);
    // `alCambiarExistencias` es una función nueva en cada render del padre: solo importan las existencias.
  }, [e]); // eslint-disable-line react-hooks/exhaustive-deps

  // Vista previa: cuánto quedaría disponible (estimación; el servidor decide con la cantidad exacta del momento).
  const leida = cantidad.trim() === "" ? null : leerCantidad(cantidad, unidad, { maximo: 1_000_000 });
  const delta = leida?.ok ? (tipo === "AJUSTE" && restar ? -leida.valor : leida.valor) : null;
  const estimado = e && delta !== null ? sumarCantidades(e.stockDisponible, delta) : null;
  const dejariaNegativo = estimado !== null && estimado < 0;

  async function enviar(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (enviando || !e) return;
    const l = leerCantidad(cantidad, unidad);
    if (!l.ok) return setAviso({ tipo: "error", texto: l.mensaje });
    if (tipo === "AJUSTE" && !motivo.trim()) return setAviso({ tipo: "error", texto: "Una corrección requiere indicar el motivo." });
    const variacion = tipo === "AJUSTE" && restar ? -l.valor : l.valor;
    setEnviando(true);
    setAviso(null);
    try {
      const r = await registrarMovimiento(productoId, { tipo, cantidad: variacion, motivo: motivo.trim() || undefined });
      setActual(r);
      setCantidad("");
      setMotivo("");
      setAviso({ tipo: "ok", texto: `Listo. Disponible ahora: ${formatearCantidad(r.stockDisponible, r.unidadVenta ?? unidad)}.` });
      movimientos.recargar();
    } catch (err) {
      setAviso({ tipo: "error", texto: mensajeError(err) });
    } finally {
      setEnviando(false);
    }
  }

  const tarjetas: { rotulo: string; valor: number | undefined; destacado?: boolean; icono: React.ReactNode; nota: string }[] = [
    { rotulo: "Disponible", valor: e?.stockDisponible, destacado: true, icono: <IconoCaja className="h-5 w-5" />, nota: "Lo que se puede vender hoy" },
    { rotulo: "En el puesto", valor: e?.stockFisico, icono: <IconoTienda className="h-5 w-5" />, nota: "Lo que tiene físicamente" },
    { rotulo: "Reservado", valor: e?.stockReservado, icono: <CandadoIcono />, nota: "Apartado para pedidos sin entregar" },
  ];

  return (
    <section id={idSeccion} aria-labelledby={`titulo-${idSeccion}`} className="scroll-mt-24 space-y-5">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-marca-100 text-marca-700">
          <IconoCaja className="h-6 w-6" />
        </span>
        <div>
          <h2 id={`titulo-${idSeccion}`} className="text-lg font-bold tracking-tight text-tinta">
            Inventario
          </h2>
          <p className="text-sm text-tinta-suave">{plural ? `Controle su mercadería en ${plural}.` : "Controle su mercadería."} Los clientes solo pueden comprar lo disponible.</p>
        </div>
      </div>

      {existencias.error ? (
        <Aviso tipo="error">{existencias.error}</Aviso>
      ) : (
        <dl className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-3 sm:gap-3" aria-busy={!e}>
          {tarjetas.map((t) => (
            <div key={t.rotulo} className={`rounded-2xl p-3 sm:p-4 ${t.destacado ? "bg-marca-100" : "bg-crema-100"}`}>
              <dt className="flex items-center gap-1.5 text-xs font-medium text-tinta-media sm:text-sm">
                <span aria-hidden="true" className={t.destacado ? "text-marca-700" : "text-tinta-suave"}>{t.icono}</span>
                {t.rotulo}
              </dt>
              <dd className={`mt-1 text-[1.45rem] font-extrabold leading-tight tabular-nums ${t.destacado ? "text-marca-800" : "text-tinta"}`} data-testid={`existencias-${t.rotulo}`}>
                {t.valor === undefined ? (
                  <>
                    <span aria-hidden="true" className="inline-block h-7 w-16 animate-pulse rounded bg-crema-200" />
                    <span className="sr-only">Cargando</span>
                  </>
                ) : (
                  formatearCantidad(t.valor, unidad)
                )}
              </dd>
              <p className="mt-0.5 text-xs leading-snug text-tinta-suave">{t.nota}</p>
            </div>
          ))}
        </dl>
      )}

      {!soloLectura && (
        <form onSubmit={enviar} noValidate className="space-y-3.5 rounded-2xl bg-crema-100 p-4" aria-label="Registrar movimiento de existencias">
          <h3 className="text-sm font-semibold text-tinta">Registrar movimiento</h3>
          <div>
            <label htmlFor={idTipo} className="block text-sm font-medium text-tinta-media">
              Tipo de movimiento
            </label>
            <select
              id={idTipo}
              value={tipo}
              onChange={(x) => {
                setTipo(x.target.value as TipoMovimientoManual);
                setAviso(null);
              }}
              disabled={enviando}
              className={clasesCampo}
            >
              {OPERACIONES.map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.texto}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-tinta-suave">{op.ayuda}</p>
          </div>

          {tipo === "AJUSTE" && (
            <fieldset className="flex flex-wrap gap-x-5 gap-y-1.5">
              <legend className="mb-1 text-sm font-medium text-tinta-media">¿Qué diferencia encontró?</legend>
              {([
                [true, "Hay menos de lo registrado (restar)"],
                [false, "Hay más de lo registrado (sumar)"],
              ] as const).map(([valor, texto]) => (
                <label key={texto} className="flex items-center gap-2 text-sm text-tinta">
                  <input type="radio" name={`sentido-${productoId}`} checked={restar === valor} onChange={() => setRestar(valor)} disabled={enviando} className="h-4 w-4 shrink-0 accent-marca-600" />
                  {texto}
                </label>
              ))}
            </fieldset>
          )}

          <div className="grid gap-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
            <div>
              <label htmlFor={idCantidad} className="block text-sm font-medium text-tinta-media">
                {etiquetaCantidad(unidad)}
              </label>
              <input
                id={idCantidad}
                value={cantidad}
                onChange={(x) => setCantidad(x.target.value)}
                inputMode={esFraccionable(unidad) ? "decimal" : "numeric"}
                autoComplete="off"
                placeholder={esFraccionable(unidad) ? "10.5" : "10"}
                aria-describedby={`${idCantidad}-ayuda`}
                disabled={enviando}
                className={clasesCampo}
              />
              <p id={`${idCantidad}-ayuda`} className="mt-1 text-xs text-tinta-suave">{ejemploCantidad(unidad)}</p>
            </div>
            <div>
              <label htmlFor={idMotivo} className="block text-sm font-medium text-tinta-media">
                Motivo {tipo === "AJUSTE" ? "(obligatorio)" : "(opcional)"}
              </label>
              <input id={idMotivo} value={motivo} onChange={(x) => setMotivo(x.target.value)} maxLength={200} placeholder={op.motivoEjemplo} disabled={enviando} className={clasesCampo} />
            </div>
          </div>

          {estimado !== null && e && (
            <p
              role="status"
              data-testid="vista-previa"
              className={`flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded-xl px-3 py-2.5 text-sm ${dejariaNegativo ? "bg-red-50 text-red-800" : "bg-marca-100 text-marca-800"}`}
            >
              <span className="font-semibold">Vista previa</span>
              <span>
                Nuevo disponible estimado: <strong className="text-base tabular-nums">{formatearCantidad(estimado, unidad)}</strong>
              </span>
              {dejariaNegativo && <span>Es menos de lo que ya está reservado.</span>}
            </p>
          )}

          <button type="submit" disabled={enviando || !e} className={`${claseBoton("primario")} w-full gap-2 sm:w-auto`}>
            {!enviando && <IconoMas className="h-4 w-4" />}
            {enviando ? "Registrando…" : op.boton}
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
          <p className="rounded-2xl bg-crema-100 p-4 text-sm text-tinta-suave">Todavía no hay movimientos. Agregue mercadería nueva para empezar a vender este producto.</p>
        ) : (
          <ul className="divide-y divide-crema-200 overflow-hidden rounded-2xl bg-crema-100">
            {movimientos.datos.datos.map((m) => {
              const variacion = m.variacionFisica !== 0 ? m.variacionFisica : m.variacionReservada;
              const esReserva = m.variacionFisica === 0;
              return (
                <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                  <span className={`w-24 shrink-0 text-right font-bold tabular-nums ${variacion > 0 ? "text-marca-700" : variacion < 0 ? "text-red-700" : "text-tinta-suave"}`}>
                    {formatearVariacion(variacion, unidad)}
                  </span>
                  <span className="min-w-[9rem] flex-1">
                    <span className="block font-medium text-tinta">{NOMBRE_TIPO[m.tipo] ?? m.tipo}</span>
                    {m.motivo && <span className="block truncate text-xs text-tinta-suave">{motivoLegible(m.motivo)}</span>}
                    {esReserva && <span className="block text-xs text-tinta-suave">No cambia lo que tiene en el puesto</span>}
                  </span>
                  <span className="w-full shrink-0 text-xs text-tinta-suave max-sm:pl-[6.75rem] sm:w-auto sm:text-right">
                    <span className="block">Disponible: {formatearCantidad(restarCantidades(m.stockFisicoDespues, m.stockReservadoDespues), unidad)}</span>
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

function CandadoIcono() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}
