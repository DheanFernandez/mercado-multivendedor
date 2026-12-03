"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Acceso } from "@/components/panel/Acceso";
import { FormularioProducto } from "@/components/panel/FormularioProducto";
import { GestorImagenes } from "@/components/panel/GestorImagenes";
import { InventarioProducto } from "@/components/panel/InventarioProducto";
import { PasosProducto } from "@/components/panel/PasosProducto";
import { PromocionProducto } from "@/components/panel/PromocionProducto";
import { PublicacionProducto } from "@/components/panel/PublicacionProducto";
import { InsigniaSituacion } from "@/components/panel/Situacion";
import { Aviso, Cargando, Contenedor, claseBoton } from "@/components/comun";
import { actualizarProducto, cambiarEstadoProducto, listarCategorias, listarCategoriasGestion, misPuestos, obtenerProducto } from "@/lib/api";
import { formatearCantidad } from "@/lib/cantidades";
import { mensajeError, useCarga } from "@/lib/hooks";
import type { ExistenciasProducto, Producto } from "@/lib/tipos";

export function EditarProducto({ id }: { id: string }) {
  return (
    <Acceso roles={["COMERCIANTE", "ADMINISTRADOR"]} titulo="Producto">
      {(perfil) => <Contenido id={id} soloLectura={perfil.rol === "ADMINISTRADOR"} />}
    </Acceso>
  );
}

function Contenido({ id, soloLectura }: { id: string; soloLectura: boolean }) {
  const producto = useCarga(`p-${id}`, () => obtenerProducto(id));
  // El administrador ve también las categorías inactivas (por si el producto usa una).
  const categorias = useCarga(`c-${soloLectura}`, () => (soloLectura ? listarCategoriasGestion() : listarCategorias()));
  const puestos = useCarga("puestos", () => (soloLectura ? Promise.resolve([]) : misPuestos()));
  const [editado, setEditado] = useState<Producto | null>(null);
  const [existencias, setExistencias] = useState<ExistenciasProducto | null>(null);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [cambiando, setCambiando] = useState(false);
  // Tras crear el producto se llega aquí con ?nuevo=1: se explica qué falta (el producto ya está guardado como borrador).
  const recienCreado = useSearchParams().get("nuevo") === "1";
  const router = useRouter();

  const p = editado ?? producto.datos;
  const error = producto.error ?? categorias.error ?? puestos.error;
  const volver = <Link href="/panel/productos" className={claseBoton("secundario")}>← Productos</Link>;

  if (error) return <Contenedor titulo="Producto" acciones={volver}><Aviso tipo="error">{error}</Aviso></Contenedor>;
  if (!p || !categorias.datos || !puestos.datos) return <Contenedor titulo="Producto" acciones={volver}><Cargando /></Contenedor>;

  const puesto = puestos.datos.find((x) => x.id === p.puestoId);
  const disponible = existencias ? existencias.stockDisponible : null;
  const tieneExistencias = !!existencias && (existencias.stockFisico > 0 || existencias.stockReservado > 0);

  async function cambiarEstado(accion: "PUBLICAR" | "DESACTIVAR") {
    setAviso(null);
    setCambiando(true);
    try {
      const nuevo = await cambiarEstadoProducto(id, accion);
      setEditado(nuevo);
      if (accion === "PUBLICAR") {
        // Publicado: se sigue con el próximo producto, sin pasos intermedios.
        router.push(`/panel/productos/nuevo?publicado=${encodeURIComponent(nuevo.nombre)}`);
        return;
      }
      setAviso({ tipo: "ok", texto: "Producto oculto del catálogo." });
    } catch (e) {
      setAviso({ tipo: "error", texto: mensajeError(e) });
    } finally {
      setCambiando(false);
    }
  }

  function irAExistencias() {
    document.getElementById("inventario")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    window.setTimeout(() => document.querySelector<HTMLInputElement>('#inventario input[inputmode]')?.focus({ preventScroll: true }), 300);
  }

  const pasos = [
    { clave: "datos", titulo: "Datos", hecho: true, enlace: "#datos" },
    { clave: "fotografia", titulo: "Fotografía", hecho: p.imagenes.length > 0, enlace: "#fotografias" },
    { clave: "existencias", titulo: "Existencias", hecho: tieneExistencias, enlace: "#inventario" },
    { clave: "publicacion", titulo: "Publicación", hecho: p.estado === "PUBLICADO", enlace: "#publicacion" },
  ];
  const siguiente = pasos.find((x) => !x.hecho);

  return (
    <Contenedor
      titulo="Editar producto"
      acciones={
        <>
          {volver}
          {p.estado === "PUBLICADO" && <Link href={`/catalogo/${p.id}`} className={claseBoton("secundario")}>Ver en catálogo</Link>}
        </>
      }
    >
      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-xl font-bold tracking-tight text-tinta" data-testid="nombre-producto">{p.nombre}</p>
        <InsigniaSituacion estado={p.estado} disponible={disponible} />
        {puesto && <span className="text-sm text-tinta-suave">Puesto {puesto.codigo}{puesto.nombre ? ` · ${puesto.nombre}` : ""}</span>}
      </div>

      {recienCreado && (
        <div className="mb-5">
          <Aviso tipo="ok">
            Producto guardado como borrador. Siga con los pasos: la fotografía y las existencias se pueden agregar ahora o después, y lo guardado no se pierde.
          </Aviso>
        </div>
      )}
      {!soloLectura && p.estado !== "PUBLICADO" && (
        <section aria-label="Publicar producto" className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-marca-600 p-5 text-white shadow-tarjeta sm:p-6">
          <div className="min-w-0">
            <p className="text-lg font-extrabold tracking-tight">{p.estado === "DESACTIVADO" ? "Este producto está oculto" : "¿Listo para vender?"}</p>
            <p className="text-sm text-white/90">Publíquelo y los clientes lo verán en el catálogo. Al publicar pasa directo a subir el siguiente producto.</p>
          </div>
          <button
            type="button"
            disabled={cambiando}
            onClick={() => void cambiarEstado("PUBLICAR")}
            className="w-full rounded-2xl bg-white px-8 py-3.5 text-base font-extrabold text-marca-800 shadow-md transition-transform duration-150 hover:bg-marca-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/60 active:scale-[0.97] disabled:opacity-60 sm:w-auto"
          >
            {cambiando ? "Publicando…" : "Publicar producto"}
          </button>
        </section>
      )}
      {!soloLectura && (
        <div className="mb-6 space-y-2">
          <PasosProducto pasos={pasos} actual={siguiente?.clave} />
          {siguiente && <p className="text-sm text-tinta-suave">Siguiente paso: <strong className="text-tinta">{siguiente.titulo}</strong>.</p>}
        </div>
      )}
      {aviso && <div className="mb-5"><Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso></div>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
        <div className="min-w-0 space-y-6">
          <section id="datos" aria-labelledby="titulo-datos" className="scroll-mt-24 rounded-3xl bg-white p-5 shadow-tarjeta ring-1 ring-crema-200 sm:p-6">
            <h2 id="titulo-datos" className="mb-1 text-lg font-bold tracking-tight text-tinta">Datos del producto</h2>
            <p className="mb-4 text-sm text-tinta-suave">Actualice la información de su producto.</p>
            <FormularioProducto
              key={`${p.nombre}|${p.precio}|${p.categoriaId}|${p.unidadVenta}|${p.presentacion}`}
              inicial={p}
              puestos={puestos.datos}
              categorias={categorias.datos}
              soloLectura={soloLectura}
              etiquetaBoton="Guardar cambios"
              unidadBloqueada={
                tieneExistencias && existencias
                  ? `No se puede cambiar: ya tiene ${formatearCantidad(existencias.stockFisico, p.unidadVenta)} en el puesto. Para vender en otra unidad, registre un producto nuevo.`
                  : undefined
              }
              alGuardar={async (d) => {
                // El puesto no se puede cambiar: solo se envían los campos editables.
                const { categoriaId, nombre, descripcion, precio, unidadVenta, presentacion } = d;
                setEditado(await actualizarProducto(id, { categoriaId, nombre, descripcion, precio, unidadVenta, presentacion }));
                setAviso({ tipo: "ok", texto: "Cambios guardados." });
              }}
            />
          </section>
          <section id="fotografias" className="scroll-mt-24 rounded-3xl bg-white p-5 shadow-tarjeta ring-1 ring-crema-200 sm:p-6">
            <GestorImagenes producto={p} soloLectura={soloLectura} alCambiar={setEditado} />
          </section>
        </div>
        <div className="min-w-0 space-y-6 lg:sticky lg:top-24">
          <div className="rounded-3xl bg-white p-5 shadow-tarjeta ring-1 ring-crema-200 sm:p-6">
            <InventarioProducto productoId={p.id} soloLectura={soloLectura} alCambiarExistencias={setExistencias} />
          </div>
          <div className="rounded-3xl bg-white p-5 shadow-tarjeta ring-1 ring-crema-200 sm:p-6">
            <PromocionProducto producto={p} soloLectura={soloLectura} />
          </div>
          <div className="rounded-3xl bg-white p-5 shadow-tarjeta ring-1 ring-crema-200 sm:p-6">
            <PublicacionProducto producto={p} disponible={disponible} soloLectura={soloLectura} ocupado={cambiando} alCambiar={cambiarEstado} alAgregarExistencias={irAExistencias} />
          </div>
        </div>
      </div>
    </Contenedor>
  );
}
