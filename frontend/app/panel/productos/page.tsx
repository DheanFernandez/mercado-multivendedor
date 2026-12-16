"use client";

import Link from "next/link";
import { useState } from "react";
import { ImagenProducto } from "@/components/catalogo/TarjetaProducto";
import { Acceso } from "@/components/panel/Acceso";
import type { Miga } from "@/components/NavegacionRuta";
import { Aviso, Cargando, Contenedor, Paginacion, Seleccion, claseBoton } from "@/components/comun";
import { IconoPapelera } from "@/components/iconos";
import { InsigniaSituacion } from "@/components/panel/Situacion";
import { OfertaRapida } from "@/components/panel/OfertaRapida";
import { cambiarEstadoProducto, listarInventario, listarProductos, listarPromociones } from "@/lib/api";
import { formatearCantidad } from "@/lib/cantidades";
import { precioTexto, unidadCorta } from "@/lib/formato";
import { mensajeError, useCarga } from "@/lib/hooks";
import { rutaPanel } from "@/lib/panel";
import type { Rol } from "@/lib/tipos";

const ROLES: Rol[] = ["COMERCIANTE", "ADMINISTRADOR"];
const RUTA: Miga[] = [{ texto: "Productos" }];

export default function PanelProductos() {
  return (
    <Acceso roles={ROLES} titulo="Mis productos" ruta={RUTA}>
      {(perfil) => <Lista esAdmin={perfil.rol === "ADMINISTRADOR"} />}
    </Acceso>
  );
}

function Lista({ esAdmin }: { esAdmin: boolean }) {
  const [estado, setEstado] = useState("");
  const [pagina, setPagina] = useState(1);
  const [aviso, setAviso] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  // Producto cuyo retiro espera confirmación (solo administrador) y retiro en curso.
  const [retirando, setRetirando] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const { datos, error, cargando, recargar } = useCarga(`${estado}|${pagina}`, () => listarProductos({ estado: estado || undefined, pagina, limite: 10 }));
  // Existencias de todos los productos visibles (máx. 100 por página en la API); si falla, la lista se muestra igual.
  const inventario = useCarga("inventario", () => listarInventario({ limite: 100 }).catch(() => null));
  const disponible = new Map(inventario.datos?.datos.map((x) => [x.productoId, x.stockDisponible]));
  // Promociones de sus productos (para «Poner en oferta» / «Quitar oferta»); si falla, la lista se muestra igual.
  const promociones = useCarga("promociones", () => listarPromociones().catch(() => null));
  const promoDe = new Map((promociones.datos ?? []).map((x) => [x.productoId, x]));

  async function cambiar(id: string, accion: "PUBLICAR" | "DESACTIVAR") {
    setAviso(null);
    setExito(null);
    try {
      await cambiarEstadoProducto(id, accion);
      recargar();
    } catch (e) {
      setAviso(mensajeError(e));
    }
  }

  /**
   * El administrador QUITA el producto del catálogo (queda «Oculto»); no lo borra: los pedidos ya hechos lo referencian y
   * su historial se conserva. El comerciante titular puede volver a publicarlo.
   */
  async function retirar(id: string, nombre: string) {
    setAviso(null);
    setExito(null);
    setEnviando(true);
    try {
      await cambiarEstadoProducto(id, "DESACTIVAR");
      setExito(`«${nombre}» ya no aparece en el catálogo (queda como Oculto). Sus pedidos anteriores se conservan.`);
      setRetirando(null);
      recargar();
    } catch (e) {
      setAviso(mensajeError(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Contenedor
      titulo={esAdmin ? "Productos" : "Mis productos"}
      ruta={rutaPanel(esAdmin ? "ADMINISTRADOR" : "COMERCIANTE", RUTA)}
      acciones={!esAdmin && <Link href="/panel/productos/nuevo" className={claseBoton("primario")}>Nuevo producto</Link>}
    >
      <div className="mb-4 max-w-xs">
        <Seleccion etiqueta="Filtrar por estado" value={estado} onChange={(e) => { setEstado(e.target.value); setPagina(1); }}>
          <option value="">Todos</option>
          <option value="BORRADOR">Borrador</option>
          <option value="PUBLICADO">Publicado</option>
          <option value="DESACTIVADO">Oculto</option>
        </Seleccion>
      </div>
      {(error || aviso) && <div className="mb-4"><Aviso tipo="error">{error ?? aviso}</Aviso></div>}
      {exito && <div className="mb-4"><Aviso tipo="ok">{exito}</Aviso></div>}
      {cargando && <Cargando />}
      {datos && (
        <>
          {datos.datos.length === 0 ? (
            <p className="rounded-3xl bg-crema-100 py-12 text-center text-tinta-suave">
              {esAdmin ? "No hay productos." : <>Aún no tiene productos. <Link href="/panel/productos/nuevo" className="font-semibold text-marca-700 underline">Registre el primero</Link>.</>}
            </p>
          ) : (
            <ul className="divide-y divide-crema-200 overflow-hidden rounded-3xl bg-white shadow-tarjeta ring-1 ring-crema-200">
              {datos.datos.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-4 p-4">
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-crema-100">
                    <ImagenProducto url={p.imagenes[0]?.url} alt={p.nombre} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-tinta">{p.nombre}</p>
                    <p className="text-sm text-tinta-suave">
                      {precioTexto(p.precio)} / {unidadCorta(p.unidadVenta)}
                      {inventario.datos && (
                        <span className={`ml-2 font-semibold ${(disponible.get(p.id) ?? 0) > 0 ? "text-marca-700" : "text-red-700"}`}>
                          {(disponible.get(p.id) ?? 0) > 0 ? `${formatearCantidad(disponible.get(p.id) ?? 0, p.unidadVenta)} disponibles` : "Sin existencias"}
                        </span>
                      )}
                    </p>
                    {!esAdmin && p.estado !== "BORRADOR" && <div className="mt-1.5"><OfertaRapida producto={p} promocion={promociones.datos ? (promoDe.get(p.id) ?? null) : undefined} alCambiar={promociones.recargar} /></div>}
                  </div>
                  <InsigniaSituacion estado={p.estado} disponible={inventario.datos ? (disponible.get(p.id) ?? 0) : null} />
                  {esAdmin && retirando === p.id ? (
                    <div role="group" aria-label={`Confirmar: quitar ${p.nombre} del catálogo`} className="flex w-full flex-wrap items-center gap-2 rounded-2xl bg-red-50 p-3 sm:w-auto">
                      <p className="text-sm font-medium text-tinta">¿Quitar «{p.nombre}» del catálogo?</p>
                      <button type="button" className={claseBoton("peligro")} disabled={enviando} onClick={() => void retirar(p.id, p.nombre)}>
                        {enviando ? "Quitando…" : "Quitar"}
                      </button>
                      <button type="button" className={claseBoton("secundario")} disabled={enviando} onClick={() => setRetirando(null)}>
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <Link href={`/panel/productos/${p.id}`} className={claseBoton("secundario")}>{esAdmin ? "Ver" : "Editar y existencias"}</Link>
                      {esAdmin && p.estado !== "DESACTIVADO" && (
                        <button
                          type="button"
                          onClick={() => { setExito(null); setAviso(null); setRetirando(p.id); }}
                          aria-label={`Quitar ${p.nombre} del catálogo`}
                          title="Quitar del catálogo"
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-crema-100 text-tinta-media transition-[background-color,color,transform] duration-150 hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 active:scale-[0.94] motion-reduce:active:scale-100"
                        >
                          <IconoPapelera className="h-[1.15rem] w-[1.15rem]" />
                        </button>
                      )}
                      {!esAdmin && (p.estado === "PUBLICADO" ? (
                        <button type="button" className={claseBoton("secundario")} onClick={() => cambiar(p.id, "DESACTIVAR")}>Ocultar del catálogo</button>
                      ) : (
                        <button type="button" className={claseBoton("primario")} onClick={() => cambiar(p.id, "PUBLICAR")}>Publicar producto</button>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <Paginacion pagina={datos.pagina} totalPaginas={datos.totalPaginas} alCambiar={setPagina} />
        </>
      )}
    </Contenedor>
  );
}
