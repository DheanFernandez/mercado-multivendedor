"use client";

import { useId, useMemo, useState } from "react";
import { PrecioProducto } from "@/components/catalogo/PrecioProducto";
import { Aviso, claseBoton, clasesCampo } from "@/components/comun";
import { type DatosPromocion, guardarPromocion, listarProductos, obtenerPromocion, quitarPromocion } from "@/lib/api";
import { esFraccionable, etiquetaCantidad, leerCantidad, nombreUnidadPlural } from "@/lib/cantidades";
import { precioTexto, precioValido } from "@/lib/formato";
import { mensajeError, useCarga } from "@/lib/hooks";
import type { OfertaPublica, Producto, Promocion } from "@/lib/tipos";

type Tipo = DatosPromocion["tipo"];

const TIPOS: { valor: Tipo; titulo: string; ayuda: string }[] = [
  { valor: "PRECIO_OFERTA", titulo: "Precio de oferta", ayuda: "Rebaje el precio. El cliente verá el precio normal tachado y el de oferta debajo." },
  { valor: "REGALO", titulo: "Regalo por su compra", ayuda: "Si el cliente lleva cierta cantidad, se lleva un producto gratis." },
  { valor: "DESCUENTO_OTRO", titulo: "Descuento en otro producto", ayuda: "Si el cliente lleva cierta cantidad, otro de sus productos tiene un descuento." },
];

/** La promoción guardada, en el formato que ve el cliente (para mostrarla con el mismo componente de precio). */
export function comoVeElCliente(p: Promocion, precioActual: string): OfertaPublica {
  if (p.tipo === "PRECIO_OFERTA" && p.precioOferta) {
    const lista = Number(precioActual);
    return { tipo: p.tipo, precioOferta: p.precioOferta, porcentajeAhorro: lista > 0 ? Math.round(((lista - Number(p.precioOferta)) * 100) / lista) : undefined, vigenteHasta: p.vigenteHasta };
  }
  return {
    tipo: p.tipo,
    compraMinima: p.compraMinima ?? undefined,
    cantidadRegalo: p.cantidadRegalo ?? undefined,
    porcentajeDescuento: p.porcentajeDescuento ?? undefined,
    beneficio: p.productoBeneficio ? { productoId: p.productoBeneficio.id, nombre: p.productoBeneficio.nombre, unidadVenta: p.productoBeneficio.unidadVenta } : undefined,
    vigenteHasta: p.vigenteHasta,
  };
}

interface Props {
  producto: Producto;
  soloLectura: boolean;
  idSeccion?: string;
}

/**
 * Oferta del producto, pensada para hacerse en pocos clics: se elige qué tipo de promoción, se completan uno o dos datos y se guarda.
 * Muestra «así lo verá el cliente» antes de guardar. Una promoción por producto; guardar de nuevo la reemplaza. El servidor valida todo
 * (el precio de oferta debe ser menor que el actual; el regalo y el descuento, sobre productos de su mismo puesto).
 */
export function PromocionProducto({ producto, soloLectura, idSeccion = "oferta" }: Props) {
  const actual = useCarga(`promo-${producto.id}`, () => obtenerPromocion(producto.id));
  const propios = useCarga("productos-promo", () => listarProductos({ puestoId: producto.puestoId, limite: 100 }).catch(() => null));
  const [guardada, setGuardada] = useState<Promocion | null | undefined>(undefined);
  const promo = guardada === undefined ? actual.datos : guardada;
  const [editando, setEditando] = useState(false);
  const [tipo, setTipo] = useState<Tipo>("PRECIO_OFERTA");
  const [precio, setPrecio] = useState("");
  const [minima, setMinima] = useState("");
  const [beneficio, setBeneficio] = useState("");
  const [cantidadRegalo, setCantidadRegalo] = useState("1");
  const [porcentaje, setPorcentaje] = useState("10");
  const [hasta, setHasta] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const id = useId();

  const otros = useMemo(() => (propios.datos?.datos ?? []).filter((p) => p.puestoId === producto.puestoId), [propios.datos, producto.puestoId]);
  const elegido = otros.find((p) => p.id === (beneficio || (tipo === "REGALO" ? producto.id : "")));
  const unidadBeneficio = elegido?.unidadVenta ?? producto.unidadVenta;

  function abrir(p?: Promocion | null) {
    setAviso(null);
    setEditando(true);
    if (p) {
      setTipo(p.tipo);
      setPrecio(p.precioOferta ?? "");
      setMinima(p.compraMinima === null ? "" : String(p.compraMinima));
      setBeneficio(p.productoBeneficio?.id ?? "");
      setCantidadRegalo(p.cantidadRegalo === null ? "1" : String(p.cantidadRegalo));
      setPorcentaje(p.porcentajeDescuento === null ? "10" : String(p.porcentajeDescuento));
      setHasta(p.vigenteHasta ? p.vigenteHasta.slice(0, 10) : "");
    } else {
      setTipo("PRECIO_OFERTA");
      setPrecio("");
      setMinima("");
      setBeneficio("");
      setCantidadRegalo("1");
      setPorcentaje("10");
      setHasta("");
    }
  }

  /** Arma los datos o devuelve el mensaje del primer problema (el servidor vuelve a validar). */
  function armar(): DatosPromocion | string {
    const datos: DatosPromocion = { tipo };
    if (hasta) {
      const fin = new Date(`${hasta}T23:59:59`);
      if (Number.isNaN(fin.getTime()) || fin.getTime() <= Date.now()) return "La fecha de fin debe ser futura.";
      datos.vigenteHasta = fin.toISOString();
    }
    if (tipo === "PRECIO_OFERTA") {
      const p = precio.trim().replace(",", ".");
      if (!precioValido(p)) return "Escriba el precio de oferta, mayor que cero y con hasta 2 decimales (por ejemplo 6.90).";
      if (Number(p) >= Number(producto.precio)) return `El precio de oferta debe ser menor que el precio actual (${precioTexto(producto.precio)}).`;
      datos.precioOferta = Number(p).toFixed(2);
      return datos;
    }
    const m = leerCantidad(minima, producto.unidadVenta, { maximo: 10_000 });
    if (!m.ok) return `Compra mínima: ${m.mensaje}`;
    datos.compraMinima = m.valor;
    const destino = tipo === "REGALO" ? beneficio || producto.id : beneficio;
    if (!destino) return tipo === "REGALO" ? "Elija el producto que se regala." : "Elija el producto que llevará el descuento.";
    datos.productoBeneficioId = destino;
    if (tipo === "REGALO") {
      const c = leerCantidad(cantidadRegalo, unidadBeneficio, { maximo: 10_000 });
      if (!c.ok) return `Cantidad de regalo: ${c.mensaje}`;
      datos.cantidadRegalo = c.valor;
    } else {
      const n = Number(porcentaje);
      if (!Number.isInteger(n) || n < 1 || n > 90) return "El descuento debe ser un porcentaje entero entre 1 y 90.";
      datos.porcentajeDescuento = n;
    }
    return datos;
  }

  async function guardar() {
    if (enviando) return;
    const datos = armar();
    if (typeof datos === "string") return setAviso({ tipo: "error", texto: datos });
    setEnviando(true);
    setAviso(null);
    try {
      setGuardada(await guardarPromocion(producto.id, datos));
      setEditando(false);
      setAviso({ tipo: "ok", texto: "Oferta guardada. Ya se ve en el catálogo." });
    } catch (e) {
      setAviso({ tipo: "error", texto: mensajeError(e) });
    } finally {
      setEnviando(false);
    }
  }

  async function quitar() {
    if (enviando) return;
    setEnviando(true);
    setAviso(null);
    try {
      await quitarPromocion(producto.id);
      setGuardada(null);
      setEditando(false);
      setAviso({ tipo: "ok", texto: "Oferta quitada. El producto vuelve a su precio normal." });
    } catch (e) {
      setAviso({ tipo: "error", texto: mensajeError(e) });
    } finally {
      setEnviando(false);
    }
  }

  // Vista previa de lo que verá el cliente con lo escrito hasta ahora.
  const vista = useMemo((): OfertaPublica | null => {
    if (tipo === "PRECIO_OFERTA") {
      const p = precio.trim().replace(",", ".");
      if (!precioValido(p) || Number(p) >= Number(producto.precio)) return null;
      return { tipo, precioOferta: Number(p).toFixed(2), porcentajeAhorro: Math.round(((Number(producto.precio) - Number(p)) * 100) / Number(producto.precio)), vigenteHasta: null };
    }
    const m = leerCantidad(minima, producto.unidadVenta, { maximo: 10_000 });
    const nombre = elegido?.nombre ?? (tipo === "REGALO" ? producto.nombre : "");
    if (!m.ok || !nombre) return null;
    if (tipo === "REGALO") {
      const c = leerCantidad(cantidadRegalo, unidadBeneficio, { maximo: 10_000 });
      return c.ok ? { tipo, compraMinima: m.valor, cantidadRegalo: c.valor, beneficio: { productoId: elegido?.id ?? producto.id, nombre, unidadVenta: unidadBeneficio }, vigenteHasta: null } : null;
    }
    const n = Number(porcentaje);
    return Number.isInteger(n) && n >= 1 && n <= 90 ? { tipo, compraMinima: m.valor, porcentajeDescuento: n, beneficio: { productoId: elegido!.id, nombre, unidadVenta: unidadBeneficio }, vigenteHasta: null } : null;
  }, [tipo, precio, minima, cantidadRegalo, porcentaje, elegido, producto, unidadBeneficio]);

  const vigenteAhora = promo && promo.vigente;

  return (
    <section id={idSeccion} aria-labelledby={`titulo-${idSeccion}`} className="scroll-mt-24 space-y-4">
      <div>
        <h2 id={`titulo-${idSeccion}`} className="text-lg font-bold tracking-tight text-tinta">
          Oferta
        </h2>
        <p className="text-sm text-tinta-suave">Atraiga clientes con un precio rebajado, un regalo o un descuento. Se ve en el catálogo y en el inicio.</p>
      </div>

      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
      {actual.error && <Aviso tipo="error">{actual.error}</Aviso>}

      {promo && !editando && (
        <div data-testid="oferta-actual" className="space-y-2 rounded-2xl bg-crema-100 p-4">
          <p className="text-sm font-semibold text-tinta">
            {vigenteAhora ? "Oferta activa" : "Oferta vencida (no se muestra a los clientes)"}
          </p>
          <PrecioProducto precio={producto.precio} unidadVenta={producto.unidadVenta} oferta={comoVeElCliente(promo, producto.precio)} />
          {!soloLectura && (
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" className={claseBoton("secundario")} onClick={() => abrir(promo)}>Cambiar oferta</button>
              <button type="button" className={claseBoton("secundario")} disabled={enviando} onClick={quitar}>Quitar oferta</button>
            </div>
          )}
        </div>
      )}

      {!promo && !editando && !soloLectura && (
        <button type="button" className={claseBoton("primario")} onClick={() => abrir(null)}>
          Poner en oferta
        </button>
      )}
      {!promo && !editando && soloLectura && <p className="text-sm text-tinta-suave">Este producto no tiene una oferta.</p>}

      {editando && !soloLectura && (
        <form
          className="space-y-4 rounded-2xl bg-crema-100 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void guardar();
          }}
          noValidate
          aria-label="Configurar oferta"
        >
          <fieldset className="grid gap-2 sm:grid-cols-3">
            <legend className="mb-1 text-sm font-medium text-tinta-media">¿Qué oferta quiere hacer?</legend>
            {TIPOS.map((t) => (
              <label key={t.valor} className={`flex cursor-pointer flex-col gap-1 rounded-xl border p-3 text-sm ${tipo === t.valor ? "border-marca-600 bg-white ring-2 ring-marca-600/30" : "border-crema-300 bg-white/60"}`}>
                <span className="flex items-center gap-2 font-semibold text-tinta">
                  <input type="radio" name={`tipo-${id}`} checked={tipo === t.valor} onChange={() => setTipo(t.valor)} className="h-4 w-4 shrink-0 accent-marca-600" />
                  {t.titulo}
                </span>
                <span className="text-xs leading-snug text-tinta-suave">{t.ayuda}</span>
              </label>
            ))}
          </fieldset>

          {tipo === "PRECIO_OFERTA" && (
            <div className="max-w-xs">
              <label htmlFor={`${id}-precio`} className="block text-sm font-medium text-tinta-media">Precio de oferta (S/)</label>
              <input id={`${id}-precio`} value={precio} onChange={(e) => setPrecio(e.target.value)} inputMode="decimal" autoComplete="off" placeholder="6.90" className={clasesCampo} autoFocus />
              <p className="mt-1 text-xs text-tinta-suave">Precio actual: {precioTexto(producto.precio)}. El de oferta debe ser menor.</p>
            </div>
          )}

          {tipo !== "PRECIO_OFERTA" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor={`${id}-min`} className="block text-sm font-medium text-tinta-media">Si el cliente lleva ({nombreUnidadPlural(producto.unidadVenta) || "cantidad"})</label>
                <input id={`${id}-min`} value={minima} onChange={(e) => setMinima(e.target.value)} inputMode={esFraccionable(producto.unidadVenta) ? "decimal" : "numeric"} autoComplete="off" placeholder="2" className={clasesCampo} autoFocus />
              </div>
              {tipo === "REGALO" ? (
                <>
                  <div>
                    <label htmlFor={`${id}-ben`} className="block text-sm font-medium text-tinta-media">Se lleva gratis</label>
                    <select id={`${id}-ben`} value={beneficio || producto.id} onChange={(e) => setBeneficio(e.target.value)} className={clasesCampo}>
                      {otros.map((p) => <option key={p.id} value={p.id}>{p.id === producto.id ? `${p.nombre} (el mismo producto)` : p.nombre}</option>)}
                      {otros.length === 0 && <option value={producto.id}>{producto.nombre} (el mismo producto)</option>}
                    </select>
                  </div>
                  <div>
                    <label htmlFor={`${id}-reg`} className="block text-sm font-medium text-tinta-media">{etiquetaCantidad(unidadBeneficio).replace("Cantidad", "Cantidad de regalo")}</label>
                    <input id={`${id}-reg`} value={cantidadRegalo} onChange={(e) => setCantidadRegalo(e.target.value)} inputMode={esFraccionable(unidadBeneficio) ? "decimal" : "numeric"} autoComplete="off" className={clasesCampo} />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label htmlFor={`${id}-ben`} className="block text-sm font-medium text-tinta-media">Tiene descuento este producto</label>
                    <select id={`${id}-ben`} value={beneficio} onChange={(e) => setBeneficio(e.target.value)} className={clasesCampo}>
                      <option value="" disabled>Elija un producto</option>
                      {otros.filter((p) => p.id !== producto.id).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor={`${id}-pct`} className="block text-sm font-medium text-tinta-media">Descuento (%)</label>
                    <input id={`${id}-pct`} value={porcentaje} onChange={(e) => setPorcentaje(e.target.value)} inputMode="numeric" autoComplete="off" className={clasesCampo} />
                  </div>
                </>
              )}
            </div>
          )}

          <div className="max-w-xs">
            <label htmlFor={`${id}-hasta`} className="block text-sm font-medium text-tinta-media">Termina el (opcional)</label>
            <input id={`${id}-hasta`} type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className={clasesCampo} />
            <p className="mt-1 text-xs text-tinta-suave">Sin fecha, la oferta sigue hasta que la quite.</p>
          </div>

          <div aria-live="polite">
            <p className="mb-1 text-sm font-medium text-tinta-media">Así lo verá el cliente</p>
            {vista ? (
              <div data-testid="vista-oferta" className="rounded-xl bg-white p-3 ring-1 ring-crema-200">
                <p className="text-sm font-semibold text-tinta">{producto.nombre}</p>
                <PrecioProducto precio={producto.precio} unidadVenta={producto.unidadVenta} oferta={vista} />
              </div>
            ) : (
              <p className="rounded-xl bg-white/60 p-3 text-sm text-tinta-suave">Complete los datos para ver cómo queda.</p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button type="submit" className={claseBoton("primario")} disabled={enviando}>{enviando ? "Guardando…" : "Guardar oferta"}</button>
            <button type="button" className={claseBoton("secundario")} disabled={enviando} onClick={() => { setEditando(false); setAviso(null); }}>Cancelar</button>
          </div>
        </form>
      )}
    </section>
  );
}
