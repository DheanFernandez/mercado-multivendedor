"use client";

import { type FormEvent, useEffect, useId, useState } from "react";
import { Aviso, claseBoton, clasesCampo } from "@/components/comun";
import { IconoCaja, IconoMas } from "@/components/iconos";
import { consultarInventario, listarMovimientos, registrarMovimiento } from "@/lib/api";
import {
  type FormaEntrada,
  convertirEntrada,
  ejemploCantidad,
  esFraccionable,
  etiquetaContenido,
  etiquetaEntrada,
  formatearCantidad,
  formatearVariacion,
  nombreUnidadPlural,
  opcionesDeEntrada,
  restarCantidades,
  sumarCantidades,
} from "@/lib/cantidades";
import { mensajeError, useCarga } from "@/lib/hooks";
import type { ExistenciasProducto, TipoMovimiento, TipoMovimientoManual } from "@/lib/tipos";

/** Agregar mercadería es la operación de todos los días; las otras son excepciones y van en «Más opciones». */
const OPERACIONES: { valor: TipoMovimientoManual; texto: string; titulo: string; ayuda: string; boton: string; motivoEjemplo: string }[] = [
  { valor: "INGRESO", texto: "Agregar mercadería nueva", titulo: "Agregar mercadería", ayuda: "Mercadería que llega al puesto. Se suma a lo que ya tiene.", boton: "Agregar al inventario", motivoEjemplo: "Compra al proveedor" },
  { valor: "DEVOLUCION", texto: "Registrar una devolución", titulo: "Registrar una devolución", ayuda: "Un cliente devuelve producto en buen estado. Se suma a lo que ya tiene.", boton: "Registrar devolución", motivoEjemplo: "Devolución de un cliente" },
  { valor: "AJUSTE", texto: "Corregir existencias", titulo: "Corregir existencias", ayuda: "Corrija una diferencia de conteo, una merma o una pérdida. El motivo es obligatorio.", boton: "Registrar corrección", motivoEjemplo: "Merma por maduración" },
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
 * del producto (kg, manojos, unidades…). La mercadería se agrega contándola como llega: en la unidad del producto, en cientos,
 * en cajas o en sacos (con lo que trae cada uno) y, en productos por gramo, en kg. La cuenta se muestra antes de guardar y el
 * servidor recibe siempre la cantidad total en la unidad del producto. Devoluciones y correcciones están en «Más opciones».
 * El comerciante titular o su personal registran; el administrador solo consulta.
 */
export function InventarioProducto({ productoId, soloLectura, alCambiarExistencias, idSeccion = "inventario" }: Props) {
  const existencias = useCarga(`inv-${productoId}`, () => consultarInventario(productoId));
  const movimientos = useCarga(`mov-${productoId}`, () => listarMovimientos(productoId, { limite: 10 }));
  const [actual, setActual] = useState<ExistenciasProducto | null>(null);
  const [tipo, setTipo] = useState<TipoMovimientoManual>("INGRESO");
  const [restar, setRestar] = useState(true);
  const [forma, setForma] = useState<FormaEntrada>("BASE");
  const [cantidad, setCantidad] = useState("");
  const [contenido, setContenido] = useState("");
  const [motivo, setMotivo] = useState("");
  const [masOpciones, setMasOpciones] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const idCantidad = useId();
  const idContenido = useId();
  const idMotivo = useId();
  const idTipo = useId();

  const e = actual ?? existencias.datos;
  const unidad = e?.unidadVenta;
  const op = OPERACIONES.find((o) => o.valor === tipo)!;
  const plural = nombreUnidadPlural(unidad);
  const opciones = opcionesDeEntrada(unidad);
  const formaActiva = opciones.find((o) => o.clave === forma) ?? opciones[0]!;

  useEffect(() => {
    if (e) alCambiarExistencias?.(e);
    // `alCambiarExistencias` es una función nueva en cada render del padre: solo importan las existencias.
  }, [e]); // eslint-disable-line react-hooks/exhaustive-deps

  // Vista previa: cuánto quedaría disponible (estimación; el servidor decide con la cantidad exacta del momento).
  const conversion = cantidad.trim() === "" ? null : convertirEntrada(cantidad, formaActiva.clave, contenido, unidad);
  const delta = conversion?.ok ? (tipo === "AJUSTE" && restar ? -conversion.total : conversion.total) : null;
  const estimado = e && delta !== null ? sumarCantidades(e.stockDisponible, delta) : null;
  const dejariaNegativo = estimado !== null && estimado < 0;

  async function enviar(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (enviando || !e) return;
    const c = convertirEntrada(cantidad, formaActiva.clave, contenido, unidad);
    if (!c.ok) return setAviso({ tipo: "error", texto: c.mensaje });
    if (tipo === "AJUSTE" && !motivo.trim()) {
      setMasOpciones(true);
      return setAviso({ tipo: "error", texto: "Una corrección requiere indicar el motivo." });
    }
    const variacion = tipo === "AJUSTE" && restar ? -c.total : c.total;
    // Sin nota escrita, el historial recuerda la cuenta («2 cajas × 50 unidades»).
    const nota = motivo.trim() || (tipo !== "AJUSTE" && c.detalle ? c.detalle : undefined);
    setEnviando(true);
    setAviso(null);
    try {
      const r = await registrarMovimiento(productoId, { tipo, cantidad: variacion, motivo: nota });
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
          <p className="text-sm text-tinta-suave">{plural ? `Su mercadería se cuenta en ${plural}.` : "Controle su mercadería."} Los clientes solo pueden comprar lo disponible.</p>
        </div>
      </div>

      {existencias.error ? (
        <Aviso tipo="error">{existencias.error}</Aviso>
      ) : (
        <dl className="grid grid-cols-2 gap-2" aria-busy={!e}>
          {([
            { rotulo: "Disponible", valor: e?.stockDisponible, nota: "Lo que se puede vender hoy", destacado: true },
            { rotulo: "En el puesto", valor: e?.stockFisico, nota: "Lo que tiene físicamente", destacado: false },
            { rotulo: "Reservado", valor: e?.stockReservado, nota: "Apartado para pedidos sin entregar", destacado: false },
          ] as const).map((t) => (
            <div key={t.rotulo} className={`rounded-2xl p-3 sm:p-4 ${t.destacado ? "col-span-2 bg-marca-100" : "bg-crema-100"}`}>
              <dt className="text-xs font-medium text-tinta-media sm:text-sm">{t.rotulo}</dt>
              <dd className={`mt-0.5 font-extrabold leading-tight tabular-nums ${t.destacado ? "text-[2rem] text-marca-800" : "text-[1.25rem] text-tinta"}`} data-testid={`existencias-${t.rotulo}`}>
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
        <form onSubmit={enviar} noValidate className="space-y-4 rounded-2xl bg-crema-100 p-4" aria-label="Registrar movimiento de existencias">
          <h3 className="text-base font-bold text-tinta">{op.titulo}</h3>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-tinta-media">¿Cómo la recibió?</legend>
            <div className="flex flex-wrap gap-2">
              {opciones.map((o) => (
                <label
                  key={o.clave}
                  className={`cursor-pointer rounded-full px-4 py-2 text-sm font-semibold ring-1 transition-colors focus-within:ring-2 focus-within:ring-marca-600 ${
                    formaActiva.clave === o.clave ? "bg-marca-600 text-white ring-marca-600" : "bg-white text-tinta ring-crema-300 hover:bg-marca-50"
                  }`}
                >
                  <input
                    type="radio"
                    name={`forma-${productoId}`}
                    value={o.clave}
                    checked={formaActiva.clave === o.clave}
                    onChange={() => {
                      setForma(o.clave);
                      setAviso(null);
                    }}
                    disabled={enviando}
                    className="sr-only"
                  />
                  {o.etiqueta}
                </label>
              ))}
            </div>
          </fieldset>

          <div className={`grid gap-3 ${formaActiva.contenedor ? "sm:grid-cols-2" : ""}`}>
            <div>
              <label htmlFor={idCantidad} className="block text-sm font-medium text-tinta-media">
                {etiquetaEntrada(formaActiva.clave, unidad)}
              </label>
              <input
                id={idCantidad}
                value={cantidad}
                onChange={(x) => setCantidad(x.target.value)}
                inputMode={formaActiva.clave === "BASE" && esFraccionable(unidad) || formaActiva.clave === "KILO" ? "decimal" : "numeric"}
                autoComplete="off"
                placeholder={formaActiva.clave === "BASE" && esFraccionable(unidad) ? "10.5" : "10"}
                aria-describedby={`${idCantidad}-ayuda`}
                disabled={enviando}
                className={`${clasesCampo} text-lg`}
              />
              <p id={`${idCantidad}-ayuda`} className="mt-1 text-xs text-tinta-suave">
                {formaActiva.clave === "BASE" ? ejemploCantidad(unidad) : formaActiva.clave === "KILO" ? "Ej.: 0.5, 2 o 12.5" : "Ej.: 2, 5 o 12"}
              </p>
            </div>
            {formaActiva.contenedor && (
              <div>
                <label htmlFor={idContenido} className="block text-sm font-medium text-tinta-media">
                  {etiquetaContenido(formaActiva.clave, unidad)}
                </label>
                <input
                  id={idContenido}
                  value={contenido}
                  onChange={(x) => setContenido(x.target.value)}
                  inputMode={esFraccionable(unidad) ? "decimal" : "numeric"}
                  autoComplete="off"
                  placeholder={esFraccionable(unidad) ? "25" : "50"}
                  disabled={enviando}
                  className={`${clasesCampo} text-lg`}
                />
                <p className="mt-1 text-xs text-tinta-suave">Cuánto contiene una sola {formaActiva.clave === "SACO" ? "saco" : "caja"}.</p>
              </div>
            )}
          </div>

          {conversion && !conversion.ok && (
            <p role="status" className="rounded-xl bg-white px-3 py-2.5 text-sm text-tinta-media">{conversion.mensaje}</p>
          )}
          {estimado !== null && conversion?.ok && e && (
            <p
              role="status"
              data-testid="vista-previa"
              className={`rounded-xl px-3 py-2.5 text-sm ${dejariaNegativo ? "bg-red-50 text-red-800" : "bg-marca-100 text-marca-800"}`}
            >
              <span className="block">
                {tipo === "AJUSTE" && restar ? "Se restarán" : "Se sumarán"}{" "}
                <strong className="text-base tabular-nums">{formatearCantidad(conversion.total, unidad)}</strong>
                {conversion.detalle && <span className="text-xs"> ({conversion.detalle})</span>}
              </span>
              <span className="block">
                Quedarán disponibles: <strong className="text-base tabular-nums">{formatearCantidad(estimado, unidad)}</strong>
                {dejariaNegativo && " · Es menos de lo que ya está reservado."}
              </span>
            </p>
          )}

          <button type="submit" disabled={enviando || !e} className={`${claseBoton("primario")} w-full gap-2 py-3 text-base`}>
            {!enviando && <IconoMas className="h-4 w-4" />}
            {enviando ? "Guardando…" : op.boton}
          </button>
          {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}

          <details open={masOpciones} onToggle={(x) => setMasOpciones(x.currentTarget.open)} className="rounded-xl bg-white px-3 py-2">
            <summary className="cursor-pointer text-sm font-semibold text-tinta-media">Más opciones (devolución, corrección, nota)</summary>
            <div className="mt-3 space-y-3 pb-1">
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
              <div>
                <label htmlFor={idMotivo} className="block text-sm font-medium text-tinta-media">
                  Motivo {tipo === "AJUSTE" ? "(obligatorio)" : "(opcional)"}
                </label>
                <input id={idMotivo} value={motivo} onChange={(x) => setMotivo(x.target.value)} maxLength={200} placeholder={op.motivoEjemplo} disabled={enviando} className={clasesCampo} />
              </div>
            </div>
          </details>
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
