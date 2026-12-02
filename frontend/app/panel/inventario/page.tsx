"use client";

import { useEffect, useRef, useState } from "react";
import { Acceso } from "@/components/panel/Acceso";
import type { Miga } from "@/components/NavegacionRuta";
import { InventarioProducto } from "@/components/panel/InventarioProducto";
import { Aviso, Cargando, Contenedor, Insignia, Paginacion, Seleccion } from "@/components/comun";
import { listarProductos, listarPuestos } from "@/lib/api";
import { useCarga } from "@/lib/hooks";
import { rutaPanel } from "@/lib/panel";
import type { Perfil } from "@/lib/tipos";

const LIMITE = 20;
const RUTA: Miga[] = [{ texto: "Inventario" }];

/**
 * Inventario por puesto. Comerciante: sus puestos. Trabajador: los puestos asignados por la administración. Ambos
 * registran movimientos; el administrador solo consulta. El backend filtra y autoriza cada producto y cada movimiento.
 */
export default function PanelInventario() {
  return (
    <Acceso roles={["COMERCIANTE", "TRABAJADOR_PUESTO", "ADMINISTRADOR"]} titulo="Inventario" ruta={RUTA}>
      {(perfil) => <Inventario perfil={perfil} />}
    </Acceso>
  );
}

function Inventario({ perfil }: { perfil: Perfil }) {
  const soloLectura = perfil.rol === "ADMINISTRADOR";
  const [puestoId, setPuestoId] = useState("");
  const [pagina, setPagina] = useState(1);
  const [elegido, setElegido] = useState<string | null>(null);
  const puestos = useCarga("puestos-inventario", () => listarPuestos({ limite: 100 }));
  const productos = useCarga(`productos-inventario|${puestoId}|${pagina}`, () => listarProductos({ puestoId: puestoId || undefined, pagina, limite: LIMITE }));
  const nombrePuesto = new Map((puestos.datos ?? []).map((p) => [p.id, `${p.codigo} · ${p.nombre}`]));
  const lista = productos.datos?.datos ?? [];
  const actual = lista.find((p) => p.id === elegido);
  const detalle = useRef<HTMLDivElement>(null);

  // En una sola columna (móvil) el detalle queda debajo de la lista: se lleva a la vista como respuesta al toque.
  useEffect(() => {
    if (!elegido || !detalle.current || window.matchMedia("(min-width: 1024px)").matches) return;
    const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    detalle.current.scrollIntoView({ behavior: reducido ? "auto" : "smooth", block: "start" });
    detalle.current.focus({ preventScroll: true });
  }, [elegido]);

  return (
    <Contenedor titulo="Inventario" ruta={rutaPanel(perfil.rol, RUTA)}>
      <p className="mb-6 max-w-2xl text-sm text-tinta-media">
        {soloLectura
          ? "Consulta de existencias de todos los puestos. Los movimientos los registran el comerciante o su personal."
          : perfil.rol === "TRABAJADOR_PUESTO"
            ? "Registre lo que llega, lo que se devuelve y las correcciones de conteo en los puestos que tiene asignados. Precios y fotografías los gestiona el comerciante."
            : "Registre lo que llega, lo que se devuelve y las correcciones de conteo de sus puestos."}
      </p>
      <div className="mb-5 max-w-xs">
        <Seleccion etiqueta="Puesto" value={puestoId} onChange={(e) => { setPuestoId(e.target.value); setPagina(1); setElegido(null); }}>
          <option value="">Todos</option>
          {(puestos.datos ?? []).map((p) => (
            <option key={p.id} value={p.id}>{p.codigo} · {p.nombre}</option>
          ))}
        </Seleccion>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <section aria-label="Productos">
          {productos.cargando ? (
            <Cargando />
          ) : productos.error ? (
            <Aviso tipo="error">{productos.error}</Aviso>
          ) : lista.length === 0 ? (
            <Aviso tipo="info">No hay productos en {puestoId ? "este puesto" : "sus puestos"} todavía.</Aviso>
          ) : (
            <ul className="space-y-2">
              {lista.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    aria-pressed={p.id === elegido}
                    onClick={() => setElegido(p.id)}
                    className={`flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left transition-[transform,background-color] duration-150 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 ${
                      p.id === elegido ? "bg-marca-100" : "bg-crema-100 hover:bg-crema-200"
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-bold text-tinta">{p.nombre}</span>
                      <span className="block truncate text-xs text-tinta-suave">{nombrePuesto.get(p.puestoId) ?? "Puesto"}</span>
                    </span>
                    <Insignia estado={p.estado} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {productos.datos && <Paginacion pagina={pagina} totalPaginas={productos.datos.totalPaginas} alCambiar={(n) => { setPagina(n); setElegido(null); }} />}
        </section>
        <div
          ref={detalle}
          tabIndex={-1}
          aria-label="Existencias del producto elegido"
          className={`min-w-0 scroll-mt-4 rounded-3xl bg-white p-5 ring-1 ring-crema-200 focus:outline-none sm:p-6 ${actual ? "" : "hidden lg:block"}`}
        >
          {actual ? (
            <>
              <p className="mb-4 text-sm text-tinta-media">
                <span className="font-bold text-tinta">{actual.nombre}</span> · {nombrePuesto.get(actual.puestoId) ?? ""}
              </p>
              <InventarioProducto key={actual.id} productoId={actual.id} soloLectura={soloLectura} />
            </>
          ) : (
            <p className="py-10 text-center text-sm text-tinta-suave">Elija un producto para ver sus existencias y registrar movimientos.</p>
          )}
        </div>
      </div>
    </Contenedor>
  );
}
