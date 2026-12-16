import { esOfertaDePrecio, etiquetaOferta, textoOferta, textoVigencia } from "@/lib/ofertas";
import { precioTexto, unidadCorta } from "@/lib/formato";
import type { OfertaPublica } from "@/lib/tipos";

interface Props {
  /** Precio normal del producto (texto exacto de la API). */
  precio: string;
  unidadVenta: string;
  oferta?: OfertaPublica;
  /** «tarjeta»: compacto para la rejilla; «detalle»: grande para la página del producto. */
  tamano?: "tarjeta" | "detalle";
}

/**
 * Precio de un producto. Con precio de oferta: el precio normal en gris y tachado, con su unidad, y DEBAJO el precio de oferta en
 * verde con el ahorro. Con regalo o descuento en otro producto: el precio normal y, debajo, la promoción en una frase sencilla
 * («Lleva 2 kg y llévate 1 kg de Mango Kent gratis»). Los importes se muestran como llegan de la API: no se calculan aquí.
 */
export function PrecioProducto({ precio, unidadVenta, oferta, tamano = "tarjeta" }: Props) {
  const grande = tamano === "detalle";
  const unidad = unidadCorta(unidadVenta);

  if (esOfertaDePrecio(oferta)) {
    const vigencia = textoVigencia(oferta);
    return (
      <div data-precio data-oferta="PRECIO_OFERTA" className={grande ? "mt-4 rounded-2xl bg-marca-50 px-4 py-3 ring-1 ring-marca-100" : "mt-auto pt-3"}>
        <p className={`${grande ? "text-lg" : "text-sm"} font-medium text-tinta-suave`}>
          <span className="sr-only">Precio normal: </span>
          <s data-precio-original className="decoration-tinta-suave/70">
            {precioTexto(precio)} / {unidad}
          </s>
        </p>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="sr-only">Precio de oferta: </span>
          <span data-precio-oferta className={`${grande ? "text-[2rem]" : "text-[1.35rem]"} font-extrabold leading-none tabular-nums tracking-tight text-marca-700`}>
            {precioTexto(oferta.precioOferta)}
          </span>
          <span className={`${grande ? "text-base" : "text-xs"} font-medium text-tinta-media`}>/ {unidad}</span>
          <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold leading-4 text-white">{etiquetaOferta(oferta)}</span>
        </p>
        {vigencia && <p className="mt-1 text-xs text-tinta-suave">{vigencia}</p>}
      </div>
    );
  }

  return (
    <div data-precio className={grande ? "mt-4" : "mt-auto pt-3"}>
      <p className={grande ? "flex flex-wrap items-baseline gap-x-2 rounded-2xl bg-marca-50 px-4 py-3 ring-1 ring-marca-100" : "flex flex-wrap items-baseline gap-x-1"}>
        <span className={`${grande ? "text-[2rem] leading-none" : "text-[1.35rem]"} font-extrabold tabular-nums tracking-tight text-marca-700`}>{precioTexto(precio)}</span>
        <span className={`${grande ? "text-base text-tinta-media" : "text-xs text-tinta-suave"} font-medium`}>{grande ? `por ${unidadVentaNombre(unidadVenta)}` : `/ ${unidad}`}</span>
      </p>
      {oferta && (
        <p data-oferta={oferta.tipo} className={`mt-1.5 flex items-start gap-1.5 rounded-xl bg-amber-50 px-2.5 py-1.5 ${grande ? "text-sm" : "text-xs"} font-medium leading-snug text-amber-900`}>
          <span className="shrink-0 rounded-full bg-red-600 px-1.5 text-[0.65rem] font-bold leading-4 text-white">{etiquetaOferta(oferta)}</span>
          <span>{textoOferta(oferta, unidadVenta)}</span>
        </p>
      )}
    </div>
  );
}

const NOMBRES: Record<string, string> = { UNIDAD: "unidad", KILOGRAMO: "kilogramo", GRAMO: "gramo", LITRO: "litro", DOCENA: "docena", MANOJO: "manojo", PAQUETE: "paquete" };
const unidadVentaNombre = (u: string) => NOMBRES[u] ?? u.toLowerCase();
