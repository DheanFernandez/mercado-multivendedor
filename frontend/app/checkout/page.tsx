"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { Aviso, claseBoton } from "@/components/comun";
import { IconoTienda } from "@/components/iconos";
import { Acceso } from "@/components/panel/Acceso";
import { ErrorApi, confirmarPedido, obtenerCarrito } from "@/lib/api";
import { rotuloPuesto } from "@/lib/carrito";
import { precioTexto, unidadCorta } from "@/lib/formato";
import { useCarga } from "@/lib/hooks";
import { claveCheckout, olvidarClaveCheckout } from "@/lib/pedidos";
import { useSesionCaducada } from "@/lib/useSesionCaducada";
import type { Carrito } from "@/lib/tipos";

/**
 * Checkout mínimo: recojo en cada puesto y pago presencial al recoger. No se cobra nada aquí. El servidor recalcula
 * precios y stock, reserva por puesto y, si el total que se muestra ya no es el vigente, responde 409 sin crear nada.
 */
export default function PaginaCheckout() {
  return (
    <Acceso roles={["CLIENTE"]} titulo="Confirmar pedido">
      {() => <Checkout />}
    </Acceso>
  );
}

function Marco({ children }: { children: ReactNode }) {
  return (
    <main className="flex-1 bg-white">
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <nav aria-label="Ruta de navegación" className="text-sm text-tinta-suave">
          <ol className="flex items-center gap-1.5">
            <li>
              <Link href="/carrito" className="font-medium text-marca-700 hover:underline">
                Mi carrito
              </Link>
            </li>
            <li aria-hidden="true">›</li>
            <li aria-current="page" className="font-medium text-tinta">
              Confirmar pedido
            </li>
          </ol>
        </nav>
        <h1 className="mt-2 text-[1.75rem] font-extrabold leading-[1.1] tracking-[-0.02em] text-tinta sm:text-[2.25rem]">Confirmar pedido</h1>
        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}

/** Opción única, mostrada como elección ya hecha (radio deshabilitado de cambiar) para que se lea qué se acuerda. */
function Opcion({ titulo, nombre, valor, texto, detalle }: { titulo: string; nombre: string; valor: string; texto: string; detalle: string }) {
  return (
    <fieldset className="rounded-2xl bg-white p-5 shadow-tarjeta ring-1 ring-crema-200">
      <legend className="sr-only">{titulo}</legend>
      <h2 className="text-base font-bold text-tinta" aria-hidden="true">
        {titulo}
      </h2>
      <label className="mt-3 flex items-start gap-3 rounded-xl bg-marca-50 p-3.5 ring-1 ring-marca-200">
        <input type="radio" name={nombre} value={valor} checked readOnly className="mt-1 h-4 w-4 accent-marca-600" />
        <span>
          <span className="block font-semibold text-tinta">{texto}</span>
          <span className="block text-sm text-tinta-media">{detalle}</span>
        </span>
      </label>
    </fieldset>
  );
}

function Checkout() {
  const router = useRouter();
  const carga = useCarga("checkout-carrito", obtenerCarrito);
  const [actual, setActual] = useState<Carrito | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sesionCaducada = useSesionCaducada();
  const carrito = actual ?? carga.datos;

  async function confirmar() {
    if (!carrito || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      // La misma clave en cada reintento: un doble clic o una respuesta perdida nunca crea dos pedidos.
      const pedido = await confirmarPedido({ claveIdempotencia: claveCheckout(), totalEsperado: carrito.total });
      olvidarClaveCheckout();
      router.replace(`/pedidos/${pedido.id}?nuevo=1`);
    } catch (err) {
      if (sesionCaducada(err)) return;
      setError(err instanceof ErrorApi ? err.message : "No se pudo confirmar el pedido. Inténtelo de nuevo.");
      // Precios o stock cambiaron: se muestra el carrito vigente (la clave se conserva; el servidor no creó nada).
      if (err instanceof ErrorApi && err.estado === 409) {
        try {
          setActual(await obtenerCarrito());
        } catch {
          /* se conserva el error ya mostrado */
        }
      }
      setEnviando(false);
    }
  }

  if (carga.cargando && !carrito) {
    return (
      <Marco>
        <p role="status" className="py-10 text-center text-sm text-tinta-suave">
          Cargando su carrito…
        </p>
      </Marco>
    );
  }
  if (!carrito) {
    return (
      <Marco>
        <Aviso tipo="error">{carga.error ?? "No se pudo cargar el carrito."}</Aviso>
      </Marco>
    );
  }
  if (carrito.puestos.length === 0) {
    return (
      <Marco>
        <div className="rounded-3xl bg-crema-100 px-6 py-12 text-center">
          <p className="text-tinta-media">Su carrito está vacío: no hay nada que confirmar.</p>
          <Link href="/catalogo" className={`${claseBoton("primario")} mt-5`}>
            Ver el catálogo
          </Link>
        </div>
      </Marco>
    );
  }

  const bloqueado = carrito.requiereRevision;
  return (
    <Marco>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="space-y-5">
          {error && <Aviso tipo="error">{error}</Aviso>}
          {bloqueado && (
            <Aviso tipo="error">
              Algunos productos cambiaron de precio o ya no tienen stock suficiente. <Link href="/carrito" className="font-semibold underline">Revise su carrito</Link> para continuar.
            </Aviso>
          )}
          <section aria-labelledby="t-productos" className="space-y-3">
            <h2 id="t-productos" className="text-base font-bold text-tinta">
              Productos por puesto
            </h2>
            {carrito.puestos.map((g) => (
              <article key={g.puesto.id} aria-label={rotuloPuesto(g.puesto)} className="rounded-2xl bg-white p-4 shadow-tarjeta ring-1 ring-crema-200 sm:p-5">
                <h3 className="flex items-center gap-2 font-semibold text-tinta">
                  <IconoTienda className="h-4 w-4 text-marca-700" />
                  {rotuloPuesto(g.puesto)}
                </h3>
                <ul className="mt-3 divide-y divide-crema-200 text-sm">
                  {g.items.map((l) => (
                    <li key={l.productoId} className="flex items-baseline justify-between gap-3 py-2">
                      <span className="min-w-0 text-tinta-media">
                        <span className="font-medium text-tinta">{l.nombre ?? "Producto no disponible"}</span>
                        <span className="block text-xs">
                          {l.cantidad} {l.unidadVenta ? unidadCorta(l.unidadVenta) : ""} × {l.precioUnitario ? precioTexto(l.precioUnitario) : "—"}
                        </span>
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums text-tinta">{l.subtotal ? precioTexto(l.subtotal) : "—"}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 flex justify-between border-t border-crema-200 pt-3 text-sm font-semibold text-tinta">
                  Subtotal del puesto <span className="tabular-nums">{precioTexto(g.subtotal)}</span>
                </p>
              </article>
            ))}
          </section>
          <Opcion
            titulo="Cómo recibe su pedido"
            nombre="modalidad"
            valor="RECOJO_EN_PUESTO"
            texto="Recojo en cada puesto del mercado"
            detalle="Cada puesto prepara su parte. Muestre el código del pedido al recoger."
          />
          <Opcion
            titulo="Cómo paga"
            nombre="pago"
            valor="PRESENCIAL_AL_RECOGER"
            texto="Pago presencial al recoger"
            detalle="Paga a cada puesto su parte cuando recoge. Ahora no se cobra nada."
          />
        </div>

        <aside aria-label="Total del pedido" className="lg:sticky lg:top-20">
          <div className="space-y-4 rounded-2xl bg-white p-5 shadow-tarjeta ring-1 ring-crema-200">
            <ul className="space-y-2 text-sm">
              {carrito.puestos.map((g) => (
                <li key={g.puesto.id} className="flex justify-between gap-3 text-tinta-media">
                  <span className="truncate">{rotuloPuesto(g.puesto)}</span>
                  <span className="shrink-0 tabular-nums text-tinta">{precioTexto(g.subtotal)}</span>
                </li>
              ))}
            </ul>
            <p className="flex items-baseline justify-between border-t border-crema-200 pt-4 font-semibold text-tinta">
              Total a pagar al recoger <span className="text-2xl font-extrabold tabular-nums text-marca-700">{precioTexto(carrito.total)}</span>
            </p>
            <button
              type="button"
              onClick={() => void confirmar()}
              disabled={enviando || bloqueado}
              aria-busy={enviando || undefined}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-marca-600 px-4 font-bold text-white shadow-sm transition-[transform,background-color] duration-150 hover:bg-marca-700 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {enviando && <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
              {enviando ? "Confirmando…" : "Confirmar pedido"}
            </button>
            <p className="text-xs text-tinta-suave">
              Al confirmar, cada puesto aparta sus productos para usted durante el plazo que verá en su pedido. Los precios los fija el mercado al confirmar.
            </p>
          </div>
        </aside>
      </div>
    </Marco>
  );
}
