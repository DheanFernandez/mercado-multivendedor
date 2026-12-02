"use client";

import type { Modo } from "@/lib/acceso";

const OPCIONES: { valor: Modo; texto: string }[] = [
  { valor: "comprar", texto: "Quiero comprar" },
  { valor: "vender", texto: "Quiero vender" },
];

/**
 * Elección comprador/vendedor de la pantalla de acceso. Son radios nativos (flechas del teclado, lector de pantalla);
 * el indicador se desliza con `transform` (220 ms, salida suave) y no se anima con movimiento reducido. La elección solo
 * orienta la navegación: los permisos los decide el backend con el rol guardado en PostgreSQL.
 */
export function SelectorModo({ modo, alCambiar }: { modo: Modo; alCambiar: (m: Modo) => void }) {
  const vender = modo === "vender";
  return (
    <fieldset className="mb-6">
      <legend className="sr-only">¿Qué quiere hacer en el mercado?</legend>
      <div className="relative grid grid-cols-2 rounded-2xl bg-crema-100 p-1 ring-1 ring-crema-200">
        <span
          aria-hidden="true"
          className={`absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-xl shadow-sm transition-[transform,background-color] duration-[220ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none ${
            vender ? "translate-x-full bg-tinta" : "translate-x-0 bg-marca-600"
          }`}
        />
        {OPCIONES.map((o) => {
          const activa = o.valor === modo;
          return (
            <label
              key={o.valor}
              className={`relative z-10 flex h-11 cursor-pointer select-none items-center justify-center rounded-xl text-sm font-bold transition-colors duration-200 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-marca-600 has-[:focus-visible]:ring-offset-2 ${
                activa ? "text-white" : "text-tinta-media hover:text-tinta"
              }`}
            >
              <input type="radio" name="modo" value={o.valor} checked={activa} onChange={() => alCambiar(o.valor)} className="sr-only" />
              {o.texto}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
