"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Aviso, claseBoton } from "@/components/comun";
import { ErrorApi, disponibilidadPagos, iniciarPagoEnLinea, obtenerPagoEnLinea, verificarPagoEnLinea } from "@/lib/api";
import { ETIQUETA_PRUEBA, type TonoPago, pagoSinResultado, presentarPago, puedePagarEnLinea } from "@/lib/pagos";
import type { PagoEnLinea, Pedido } from "@/lib/tipos";

const INTERVALO_MS = 4_000;
const MAX_CONSULTAS = 8;

/** Lleva al cliente al checkout de Mercado Pago (sitio externo). */
export const irAlCheckout = (url: string) => window.location.assign(url);

/**
 * Estado del pago en línea de un pedido. Con `retorno` (el cliente vuelve del checkout) pide al backend que CONSULTE a
 * Mercado Pago y repite unas pocas veces mientras no haya resultado. Nunca deduce nada de la URL de retorno.
 */
export function usePagoEnLinea(pedidoId: string, retorno: boolean, alCambiar: () => void) {
  const [pago, setPago] = useState<PagoEnLinea | null>(null);
  const [disponible, setDisponible] = useState(false);
  const [cargado, setCargado] = useState(false);
  const [verificando, setVerificando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const anterior = useRef<string | null>(null);

  const aplicar = useCallback(
    (p: PagoEnLinea | null) => {
      setPago(p);
      // Si el estado cambió (p. ej. quedó aprobado), el pedido también cambió: se recarga.
      const firma = p ? `${p.id}:${p.estado}:${p.montoReembolsado}` : null;
      if (anterior.current !== null && firma !== anterior.current) alCambiar();
      anterior.current = firma;
    },
    [alCambiar],
  );

  const verificar = useCallback(async () => {
    setVerificando(true);
    setError(null);
    try {
      const r = await verificarPagoEnLinea(pedidoId);
      aplicar(r.pago);
      return r.pago;
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : "No se pudo consultar el pago. Inténtelo de nuevo.");
      return null;
    } finally {
      setVerificando(false);
    }
  }, [aplicar, pedidoId]);

  useEffect(() => {
    let vivo = true;
    void (async () => {
      const [d, p] = await Promise.allSettled([disponibilidadPagos(), obtenerPagoEnLinea(pedidoId)]);
      if (!vivo) return;
      setDisponible(d.status === "fulfilled" && d.value.mercadoPago.disponible);
      const inicial = p.status === "fulfilled" ? p.value.pago : null;
      anterior.current = inicial ? `${inicial.id}:${inicial.estado}:${inicial.montoReembolsado}` : null;
      setPago(inicial);
      setCargado(true);
      if (!retorno || !inicial) return;
      // Vuelta del checkout: consulta inmediata y unas pocas más mientras no haya resultado.
      let actual: PagoEnLinea | null = inicial;
      for (let i = 0; vivo && i < MAX_CONSULTAS && (i === 0 || pagoSinResultado(actual)); i++) {
        if (i > 0) await new Promise((ok) => setTimeout(ok, INTERVALO_MS));
        if (!vivo) return;
        actual = (await verificar()) ?? actual;
      }
    })();
    return () => {
      vivo = false;
    };
    // Solo al montar (o al cambiar de pedido): la verificación periódica no debe reiniciarse en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedidoId, retorno]);

  return { pago, disponible, cargado, verificando, error, setError, verificar, aplicar };
}

const CLASES: Record<TonoPago, string> = {
  pendiente: "bg-amber-50 ring-amber-200",
  proceso: "bg-amber-50 ring-amber-200",
  ok: "bg-marca-50 ring-marca-200",
  error: "bg-red-50 ring-red-200",
  neutro: "bg-crema-100 ring-crema-200",
};

/** Panel del pago en línea en la pantalla del pedido. No se muestra si Mercado Pago no está disponible y nunca se usó. */
export function PanelPagoEnLinea({ pedido, estado, errorInicial }: { pedido: Pedido; estado: ReturnType<typeof usePagoEnLinea>; errorInicial?: string | null }) {
  const { pago, disponible, cargado, verificando, error, setError, verificar } = estado;
  const [iniciando, setIniciando] = useState(false);
  const ofrecer = puedePagarEnLinea(
    disponible,
    pedido.subpedidos.map((s) => s.estado),
    pago,
  );
  if (!cargado || (!pago && !ofrecer)) return errorInicial ? <Aviso tipo="error">{errorInicial}</Aviso> : null;

  async function pagar() {
    setIniciando(true);
    setError(null);
    try {
      const r = await iniciarPagoEnLinea(pedido.id);
      if (r.pago.urlCheckout) irAlCheckout(r.pago.urlCheckout);
      else setError("Mercado Pago no devolvió el enlace de pago. Inténtelo de nuevo.");
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : "No se pudo abrir Mercado Pago. Puede pagar al recoger.");
    } finally {
      setIniciando(false);
    }
  }

  const vista = pago ? presentarPago(pago) : null;
  const prueba = pago ? pago.entorno === "PRUEBA" : true;
  return (
    <section aria-labelledby="t-pago-linea" className={`space-y-3 rounded-2xl p-4 ring-1 ${vista ? CLASES[vista.tono] : "bg-white shadow-tarjeta ring-crema-200"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="t-pago-linea" className="text-sm font-bold text-tinta">
          {vista ? vista.titulo : "Pagar en línea"}
        </h2>
        {prueba && <span className="rounded-full bg-tinta px-2 py-0.5 text-[0.7rem] font-semibold text-white">{ETIQUETA_PRUEBA}</span>}
      </div>
      {errorInicial && !error && <Aviso tipo="error">{errorInicial}</Aviso>}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {vista ? (
        <p className="text-sm text-tinta-media">{vista.detalle}</p>
      ) : (
        <p className="text-sm text-tinta-media">Puede pagar ahora con Mercado Pago en lugar de pagar al recoger. Es un entorno de pruebas: no se cobra dinero real.</p>
      )}
      {verificando && (
        <p role="status" className="flex items-center gap-2 text-sm text-tinta-media">
          <span aria-hidden="true" className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-tinta/20 border-t-tinta" />
          Consultando el pago con Mercado Pago…
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {vista?.continuar && (
          <button type="button" className={claseBoton("primario")} onClick={() => irAlCheckout(vista.continuar!)}>
            Ir a pagar con Mercado Pago
          </button>
        )}
        {ofrecer && (
          <button type="button" className={claseBoton("primario")} disabled={iniciando} aria-busy={iniciando || undefined} onClick={() => void pagar()}>
            {iniciando ? "Abriendo Mercado Pago…" : pago ? "Intentar de nuevo con Mercado Pago" : "Pagar con Mercado Pago"}
          </button>
        )}
        {vista?.verificar && (
          <button type="button" className={claseBoton("secundario")} disabled={verificando} onClick={() => void verificar()}>
            Ya pagué: verificar
          </button>
        )}
      </div>
    </section>
  );
}
