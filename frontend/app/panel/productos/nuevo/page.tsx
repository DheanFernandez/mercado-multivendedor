"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Acceso } from "@/components/panel/Acceso";
import { FormularioProducto } from "@/components/panel/FormularioProducto";
import { PasosProducto } from "@/components/panel/PasosProducto";
import { Aviso, Cargando, Contenedor, claseBoton } from "@/components/comun";
import { crearProducto, listarCategorias, listarProductos, misPuestos } from "@/lib/api";
import { useCarga } from "@/lib/hooks";

export default function NuevoProducto() {
  return (
    <Acceso roles={["COMERCIANTE"]} titulo="Nuevo producto">
      {() => (
        <Suspense fallback={<Cargando />}>
          <Formulario />
        </Suspense>
      )}
    </Acceso>
  );
}

const PASOS = [
  { clave: "datos", titulo: "Datos", hecho: false, enlace: "#datos" },
  { clave: "fotografia", titulo: "Fotografía", hecho: false, enlace: "#despues" },
  { clave: "existencias", titulo: "Existencias", hecho: false, enlace: "#despues" },
  { clave: "publicacion", titulo: "Publicación", hecho: false, enlace: "#despues" },
];

function Formulario() {
  const router = useRouter();
  // Tras publicar un producto se llega aquí con ?publicado=<nombre>: se confirma y se invita a subir el siguiente.
  const publicado = useSearchParams().get("publicado");
  const puestos = useCarga("puestos", misPuestos);
  const categorias = useCarga("categorias", listarCategorias);
  // Sus productos actuales: el formulario avisa si el nombre ya existe en el puesto (evita duplicar al recargar o reintentar).
  const existentes = useCarga("productos-existentes", () => listarProductos({ limite: 100 }).catch(() => null));
  const error = puestos.error ?? categorias.error;

  return (
    <Contenedor titulo="Nuevo producto" acciones={<Link href="/panel/productos" className={claseBoton("secundario")}>← Mis productos</Link>}>
      {publicado && (
        <div className="mb-5 max-w-3xl">
          <Aviso tipo="ok">«{publicado}» ya está publicado y se ve en el catálogo. Suba aquí su siguiente producto.</Aviso>
        </div>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {(puestos.cargando || categorias.cargando) && <Cargando />}
      {puestos.datos && categorias.datos && (
        puestos.datos.length === 0 ? (
          <Aviso tipo="info">Todavía no tiene puestos asignados. Solicite a un administrador que registre su puesto.</Aviso>
        ) : categorias.datos.length === 0 ? (
          <Aviso tipo="info">Aún no hay categorías disponibles. Un administrador debe crearlas primero.</Aviso>
        ) : (
          <div className="max-w-3xl space-y-5">
            <PasosProducto pasos={PASOS} actual="datos" />
            <p className="text-sm text-tinta-suave">
              Empiece por los datos. Se guarda como <strong className="text-tinta">borrador</strong>: la fotografía, las existencias y la publicación son los pasos siguientes y puede hacerlos ahora o más tarde.
            </p>
            <section id="datos" aria-labelledby="titulo-datos-nuevo" className="rounded-3xl bg-white p-5 shadow-tarjeta ring-1 ring-crema-200 sm:p-6">
              <h2 id="titulo-datos-nuevo" className="mb-4 text-lg font-bold tracking-tight text-tinta">Datos del producto</h2>
              <FormularioProducto
                puestos={puestos.datos}
                categorias={categorias.datos}
                existentes={existentes.datos?.datos ?? []}
                etiquetaBoton="Guardar y continuar"
                alGuardar={async (d) => {
                  const p = await crearProducto(d);
                  // El producto ya existe (borrador): la dirección lleva su identificador, así que recargar no crea otro.
                  router.push(`/panel/productos/${p.id}?nuevo=1`);
                }}
              />
            </section>
            <p id="despues" className="text-xs text-tinta-suave">Después de guardar se abre el producto para agregar la fotografía, registrar las existencias y publicarlo.</p>
          </div>
        )
      )}
    </Contenedor>
  );
}
