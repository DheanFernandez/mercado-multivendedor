"use client";

import Link from "next/link";
import { type FormEvent, useRef, useState } from "react";
import { Aviso, Entrada, Seleccion, claseBoton, clasesCampo } from "@/components/comun";
import type { DatosProducto } from "@/lib/api";
import { UNIDADES, precioValido } from "@/lib/formato";
import { esFraccionable } from "@/lib/cantidades";
import { mensajeError } from "@/lib/hooks";
import { unidadSugerida } from "@/lib/unidades";
import type { Categoria, Producto, Puesto } from "@/lib/tipos";

interface Props {
  inicial?: Producto;
  puestos: Puesto[];
  categorias: Categoria[];
  soloLectura?: boolean;
  etiquetaBoton: string;
  alGuardar: (datos: DatosProducto) => Promise<void>;
  /** Productos que ya tiene el comerciante: en el alta avisa si el nombre se repite en el mismo puesto (evita duplicar al recargar o reintentar). */
  existentes?: Producto[];
  /** Si se indica, la unidad no se puede cambiar (el producto ya tiene existencias en esa unidad) y se explica por qué. */
  unidadBloqueada?: string;
}

const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Formulario de alta/edición (paso 1 «Datos del producto»). Las validaciones son de comodidad; el backend las vuelve a aplicar.
 * La categoría y el nombre sugieren una unidad de venta, pero cada producto se configura individualmente: la sugerencia deja de
 * aplicarse en cuanto la persona elige una unidad. El producto se guarda como borrador: la fotografía y las existencias pueden
 * llegar después sin perder lo ya guardado.
 */
export function FormularioProducto({ inicial, puestos, categorias, soloLectura, etiquetaBoton, alGuardar, existentes = [], unidadBloqueada }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const enCurso = useRef(false); // un doble clic no debe crear dos productos
  const [nombre, setNombre] = useState(inicial?.nombre ?? "");
  const [categoriaId, setCategoriaId] = useState(inicial?.categoriaId ?? "");
  const [puestoId, setPuestoId] = useState(inicial ? inicial.puestoId : puestos.length === 1 ? puestos[0]!.id : "");
  const [unidad, setUnidad] = useState(inicial?.unidadVenta ?? "UNIDAD");
  const [eligioUnidad, setEligioUnidad] = useState(!!inicial);
  const [sugerida, setSugerida] = useState<string | null>(null);
  const [duplicado, setDuplicado] = useState<Producto | null>(null);
  const [confirmaDuplicado, setConfirmaDuplicado] = useState(false);

  const categoriasOpcion = categorias.filter((c) => c.activa || c.id === inicial?.categoriaId);

  function sugerir(nuevoNombre: string, nuevaCategoriaId: string) {
    if (eligioUnidad || inicial) return;
    const slug = categorias.find((c) => c.id === nuevaCategoriaId)?.slug;
    const u = unidadSugerida(slug, nuevoNombre);
    if (u) {
      setUnidad(u);
      setSugerida(u);
    }
  }

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (enCurso.current) return;
    const d = new FormData(e.currentTarget);
    const precio = String(d.get("precio")).trim();
    const nombreLimpio = nombre.trim();
    if (!inicial && !puestoId) return setError("Seleccione el puesto donde venderá el producto.");
    if (!nombreLimpio) return setError("El nombre es obligatorio.");
    if (!precioValido(precio)) return setError("Ingrese un precio mayor que cero con hasta 2 decimales (por ejemplo 3.50).");
    if (!categoriaId) return setError("Seleccione una categoría.");
    if (!inicial && !confirmaDuplicado) {
      const igual = existentes.find((p) => p.puestoId === puestoId && normalizar(p.nombre) === normalizar(nombreLimpio));
      if (igual) {
        setDuplicado(igual);
        return setError(null);
      }
    }
    setError(null);
    enCurso.current = true;
    setGuardando(true);
    try {
      await alGuardar({
        puestoId: inicial ? undefined : puestoId,
        categoriaId,
        nombre: nombreLimpio,
        descripcion: String(d.get("descripcion")).trim(),
        precio,
        unidadVenta: unidad,
        presentacion: String(d.get("presentacion")).trim(),
      });
    } catch (err) {
      setError(mensajeError(err));
      enCurso.current = false;
    } finally {
      setGuardando(false);
      // En la edición se puede guardar otra vez; en el alta se queda bloqueado mientras se abre el producto creado (no se duplica).
      if (inicial) enCurso.current = false;
    }
  }

  const unidadInfo = UNIDADES[unidad];
  const nombreCategoria = categorias.find((c) => c.id === categoriaId)?.nombre;
  const ayudaUnidad = unidadBloqueada
    ? unidadBloqueada
    : esFraccionable(unidad)
      ? "Se vende por peso o volumen: admite decimales (0.25, 1.5, 10.5)."
      : "Se vende por unidades completas: no admite decimales.";

  return (
    <form onSubmit={enviar} noValidate className="grid gap-4 sm:grid-cols-2">
      {error && <div className="sm:col-span-2"><Aviso tipo="error">{error}</Aviso></div>}
      {duplicado && (
        <div className="sm:col-span-2 space-y-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900" role="alert">
          <p>
            Ya tiene un producto llamado <strong>{duplicado.nombre}</strong> en este puesto. Puede abrirlo y completarlo, o crear otro con el mismo nombre.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href={`/panel/productos/${duplicado.id}`} className={claseBoton("secundario")}>Abrir el producto existente</Link>
            <button type="button" className={claseBoton("secundario")} onClick={() => { setConfirmaDuplicado(true); setDuplicado(null); }}>
              Crear otro de todos modos
            </button>
          </div>
        </div>
      )}
      <fieldset disabled={soloLectura || guardando} className="contents">
        {!inicial && (
          <div className="sm:col-span-2">
            <Seleccion etiqueta="Puesto" name="puestoId" required value={puestoId} onChange={(e) => { setPuestoId(e.target.value); setDuplicado(null); setConfirmaDuplicado(false); }}>
              <option value="" disabled>Seleccione un puesto</option>
              {puestos.map((p) => (
                <option key={p.id} value={p.id}>{p.codigo} · {p.nombre}</option>
              ))}
            </Seleccion>
          </div>
        )}
        <div className="sm:col-span-2">
          <Entrada
            etiqueta="Nombre del producto"
            name="nombre"
            required
            maxLength={150}
            value={nombre}
            onChange={(e) => { setNombre(e.target.value); setDuplicado(null); setConfirmaDuplicado(false); }}
            onBlur={() => sugerir(nombre, categoriaId)}
          />
        </div>
        <Seleccion
          etiqueta="Categoría"
          name="categoriaId"
          required
          value={categoriaId}
          onChange={(e) => {
            setCategoriaId(e.target.value);
            sugerir(nombre, e.target.value);
          }}
        >
          <option value="" disabled>Seleccione una categoría</option>
          {categoriasOpcion.map((c) => (
            <option key={c.id} value={c.id}>{c.nombre}{c.activa ? "" : " (inactiva)"}</option>
          ))}
        </Seleccion>
        <div>
          <label className="block text-sm font-medium text-tinta-media">
            Unidad de venta
            <select
              name="unidadVenta"
              required
              value={unidad}
              disabled={!!unidadBloqueada}
              aria-describedby="ayuda-unidad"
              onChange={(e) => { setUnidad(e.target.value); setEligioUnidad(true); setSugerida(null); }}
              className={clasesCampo}
            >
              {Object.entries(UNIDADES).map(([valor, u]) => (
                <option key={valor} value={valor}>{u.nombre}</option>
              ))}
            </select>
          </label>
          <p id="ayuda-unidad" className="mt-1 text-xs text-tinta-suave">
            {sugerida === unidad && !unidadBloqueada && (nombreCategoria ? <>Sugerida según el producto y su categoría ({nombreCategoria}). </> : <>Sugerida según el producto. </>)}
            {ayudaUnidad}
          </p>
        </div>
        <Entrada etiqueta={`Precio por ${unidadInfo?.corto ?? "unidad"} (S/)`} name="precio" required inputMode="decimal" placeholder="0.00" defaultValue={inicial?.precio} />
        <Entrada etiqueta="Presentación (opcional)" name="presentacion" maxLength={100} placeholder={unidad === "KILOGRAMO" ? "Venta por kilo" : "Botella de 1 L, bolsa de 1 kg…"} defaultValue={inicial?.presentacion ?? ""} />
        <label className="block text-sm font-medium text-tinta-media sm:col-span-2">
          Descripción (opcional)
          <textarea name="descripcion" rows={4} maxLength={2000} defaultValue={inicial?.descripcion ?? ""} className={clasesCampo} />
        </label>
        {!soloLectura && (
          <div className="sm:col-span-2">
            <button type="submit" className={claseBoton("primario")} disabled={guardando}>
              {guardando ? "Guardando…" : etiquetaBoton}
            </button>
          </div>
        )}
      </fieldset>
    </form>
  );
}
