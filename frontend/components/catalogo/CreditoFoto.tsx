"use client";

import { useEffect, useState } from "react";
import { esFotoIlustrativa } from "@/components/catalogo/TarjetaProducto";

interface Procedencia { archivo: string; autor: string; licencia: string; paginaOrigen?: string }

let registro: Promise<Procedencia[]> | null = null;
/** Procedencia de las fotos de demostración (la misma que valida `npm run db:dev:fotos`); se lee una vez por sesión. */
const leerRegistro = () =>
  (registro ??= fetch("/demo/productos/procedencia.json")
    .then((r) => (r.ok ? r.json() : []))
    .then((d: unknown) => (Array.isArray(d) ? (d as Procedencia[]) : []))
    .catch(() => []));

/**
 * Crédito de una foto ilustrativa de stock: autor, licencia y enlace a su origen (lo exige CC BY y da transparencia en
 * las demás). Las fotos que sube un comerciante no llevan crédito de terceros. Presentado como una nota discreta bajo la
 * foto, con un icono de cámara, para que se lea como un pie de foto y no como un aviso legal.
 */
export function CreditoFoto({ url }: { url?: string | null }) {
  const [entrada, setEntrada] = useState<Procedencia | null>(null);
  useEffect(() => {
    if (!esFotoIlustrativa(url)) return;
    const archivo = new URL(url!, "http://x").pathname.split("/").pop();
    let vigente = true;
    void leerRegistro().then((l) => vigente && setEntrada(l.find((e) => e.archivo === archivo) ?? null));
    return () => {
      vigente = false;
    };
  }, [url]);
  if (!entrada) return null;
  return (
    <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-tinta-suave">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 h-3.5 w-3.5 shrink-0">
        <path d="M4 8h3l1.6-2h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" />
        <circle cx="12" cy="13" r="3.5" />
      </svg>
      <span>
        Foto ilustrativa:{" "}
        {entrada.paginaOrigen ? (
          <a href={entrada.paginaOrigen} target="_blank" rel="noopener noreferrer" className="rounded font-medium text-tinta-media underline decoration-crema-400 underline-offset-2 hover:text-marca-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600">
            {entrada.autor}
          </a>
        ) : (
          entrada.autor
        )}
        , {entrada.licencia}. No es una foto del puesto.
      </span>
    </p>
  );
}
