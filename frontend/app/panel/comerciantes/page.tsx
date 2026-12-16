"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { Acceso } from "@/components/panel/Acceso";
import type { Miga } from "@/components/NavegacionRuta";
import { rutaPanel } from "@/lib/panel";

const RUTA: Miga[] = [{ texto: "Comerciantes" }];
import { Aviso, Cargando, Contenedor, Entrada, Paginacion, claseBoton, totalPaginasEstimado } from "@/components/comun";
import { actualizarComerciante, cambiarEstadoComerciante, cambiarRolUsuario, invitarUsuario, listarComerciantes, listarUsuarios, registrarComerciante } from "@/lib/api";
import { mensajeError, useCarga } from "@/lib/hooks";
import type { Perfil } from "@/lib/tipos";

const LIMITE = 10;

export default function PanelComerciantes() {
  return (
    <Acceso roles={["ADMINISTRADOR"]} titulo="Comerciantes" ruta={RUTA}>
      {() => <Gestion />}
    </Acceso>
  );
}

type Mensaje = { tipo: "ok" | "error"; texto: string } | null;

function Gestion() {
  const [pagina, setPagina] = useState(1);
  const [editando, setEditando] = useState<string | null>(null);
  // Búsquedas auxiliares (hasta 100 registros) para mostrar nombres y detectar usuarios sin perfil.
  const usuarios = useCarga("usuarios", () => listarUsuarios({ limite: 100 }));
  const todos = useCarga("comerciantes-todos", () => listarComerciantes({ limite: 100 }));
  // Tabla paginada en el servidor.
  const tabla = useCarga(`comerciantes|${pagina}`, () => listarComerciantes({ limite: LIMITE, desplazamiento: (pagina - 1) * LIMITE }));
  const [mensaje, setMensaje] = useState<Mensaje>(null);
  const [ocupado, setOcupado] = useState(false);

  const recargar = () => {
    usuarios.recargar();
    todos.recargar();
    tabla.recargar();
  };
  const error = usuarios.error ?? todos.error ?? tabla.error;
  const porId = new Map((usuarios.datos ?? []).map((u) => [u.id, u]));
  const conPerfil = new Set((todos.datos ?? []).map((c) => c.usuarioId));
  // Cuentas activas que pueden convertirse en comerciante: clientes, o comerciantes a los que les falta el perfil.
  const candidatos = (usuarios.datos ?? []).filter((u) => u.estado === "ACTIVO" && (u.rol === "CLIENTE" || u.rol === "COMERCIANTE") && !conPerfil.has(u.id));

  async function operar(accion: () => Promise<unknown>, ok: string) {
    setOcupado(true);
    setMensaje(null);
    try {
      await accion();
      setMensaje({ tipo: "ok", texto: ok });
      setEditando(null);
      return true;
    } catch (err) {
      setMensaje({ tipo: "error", texto: mensajeError(err) });
      return false;
    } finally {
      setOcupado(false);
      recargar();
    }
  }

  /** Invita al usuario (rol COMERCIANTE) y registra su perfil comercial. Requiere la clave de servicio de Supabase en el backend. */
  async function invitar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formulario = e.currentTarget;
    const d = new FormData(formulario);
    const nombreComercial = String(d.get("nombreComercial")).trim();
    if (!nombreComercial) return setMensaje({ tipo: "error", texto: "El nombre comercial es obligatorio." });
    setOcupado(true);
    setMensaje(null);
    let usuarioId: string | null = null;
    try {
      const usuario = await invitarUsuario({
        email: String(d.get("email")).trim(),
        nombres: String(d.get("nombres")).trim(),
        apellidos: String(d.get("apellidos")).trim(),
        telefono: String(d.get("telefono")).trim() || undefined,
        rol: "COMERCIANTE",
      });
      usuarioId = usuario.id;
      await registrarComerciante({ usuarioId, nombreComercial });
      formulario.reset();
      setMensaje({ tipo: "ok", texto: "Comerciante registrado. Recibirá una invitación por correo; para definir su contraseña debe usar «¿Olvidó su contraseña?»." });
    } catch (err) {
      setMensaje({
        tipo: "error",
        texto: usuarioId
          ? `Se invitó al usuario, pero no se pudo registrar su perfil comercial: ${mensajeError(err)} Complételo en «Usuarios comerciantes sin perfil».`
          : mensajeError(err),
      });
    } finally {
      setOcupado(false);
      recargar();
    }
  }

  /**
   * Convierte una cuenta existente en comerciante: rol COMERCIANTE (si hace falta) y perfil comercial con su nombre.
   * No crea puesto: el puesto se da de alta después en «Puestos». El servidor autoriza cada paso (solo administrador).
   */
  async function asignarComerciante(u: Perfil) {
    setOcupado(true);
    setMensaje(null);
    const hecho: string[] = [];
    try {
      if (u.rol !== "COMERCIANTE") {
        await cambiarRolUsuario(u.id, "COMERCIANTE");
        hecho.push("rol Comerciante asignado");
      }
      const nombreComercial = `${u.nombres} ${u.apellidos}`.trim().slice(0, 150);
      await registrarComerciante({ usuarioId: u.id, nombreComercial });
      hecho.push("perfil comercial creado");
      setMensaje({ tipo: "ok", texto: `${nombreComercial} ya es comerciante. Puede crear su puesto desde «Puestos».` });
    } catch (err) {
      const parcial = hecho.length ? ` Quedó hecho: ${hecho.join(" y ")}.` : "";
      setMensaje({ tipo: "error", texto: `${mensajeError(err)}${parcial}` });
    } finally {
      setOcupado(false);
      recargar();
    }
  }

  async function guardarNombre(e: FormEvent<HTMLFormElement>, id: string) {
    e.preventDefault();
    const nombre = String(new FormData(e.currentTarget).get("nombreComercial")).trim();
    await operar(() => actualizarComerciante(id, { nombreComercial: nombre }), "Nombre comercial actualizado.");
  }

  const tarjeta = "rounded-xl border border-crema-200 bg-white p-5";

  return (
    <Contenedor titulo="Comerciantes" ruta={rutaPanel("ADMINISTRADOR", RUTA)} acciones={<Link href="/panel/puestos" className={claseBoton("secundario")}>Puestos</Link>}>
      {error && <div className="mb-4"><Aviso tipo="error">{error}</Aviso></div>}
      {mensaje && <div className="mb-4"><Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso></div>}

      <div className="mb-8 grid gap-6 lg:grid-cols-2">
        <section className={tarjeta} aria-labelledby="t-asignar">
          <h2 id="t-asignar" className="mb-1 text-lg font-medium text-tinta">Asignar comerciante a una cuenta</h2>
          <p className="mb-4 text-sm text-tinta-suave">
            La persona crea antes su cuenta en «Crear cuenta». Con el botón pasa a ser comerciante, sin permisos de administración. Su puesto se crea después en «Puestos».
          </p>
          <ListaCandidatos candidatos={candidatos} ocupado={ocupado} alAsignar={(u) => void asignarComerciante(u)} />
        </section>

        <section className={tarjeta} aria-labelledby="t-invitar">
          <h2 id="t-invitar" className="mb-1 text-lg font-medium text-tinta">Invitar nuevo comerciante</h2>
          <p className="mb-4 text-sm text-tinta-suave">Crea la cuenta, envía la invitación por correo y registra el perfil. Requiere la clave de servicio de Supabase configurada en el servidor.</p>
          <form onSubmit={invitar} noValidate className="grid gap-3 sm:grid-cols-2">
            <fieldset disabled={ocupado} className="contents">
              <Entrada etiqueta="Nombres" name="nombres" required maxLength={100} />
              <Entrada etiqueta="Apellidos" name="apellidos" required maxLength={100} />
              <div className="sm:col-span-2"><Entrada etiqueta="Correo electrónico" name="email" type="email" required /></div>
              <Entrada etiqueta="Teléfono (opcional)" name="telefono" type="tel" />
              <Entrada etiqueta="Nombre comercial" name="nombreComercial" required maxLength={150} />
              <div className="sm:col-span-2"><button type="submit" className={claseBoton("primario")}>{ocupado ? "Procesando…" : "Invitar y registrar"}</button></div>
            </fieldset>
          </form>
        </section>
      </div>

      <h2 className="mb-3 text-lg font-medium text-tinta">Comerciantes registrados</h2>
      {tabla.cargando && <Cargando />}
      {tabla.datos && (
        <>
          <div className="overflow-x-auto rounded-xl border border-crema-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-crema-200 text-xs uppercase text-tinta-suave">
                <tr><th className="px-4 py-3">Nombre comercial</th><th className="px-4 py-3">Titular</th><th className="px-4 py-3">Correo</th><th className="px-4 py-3">Estado</th><th className="px-4 py-3">Acciones</th></tr>
              </thead>
              <tbody className="divide-y divide-crema-200">
                {tabla.datos.map((c) => {
                  const u = porId.get(c.usuarioId);
                  return (
                    <tr key={c.id}>
                      <td className="px-4 py-3 font-medium text-tinta">
                        {editando === c.id ? (
                          <form onSubmit={(e) => guardarNombre(e, c.id)} className="flex gap-2">
                            <input name="nombreComercial" defaultValue={c.nombreComercial} required maxLength={150} aria-label="Nombre comercial" className="w-full rounded-md border border-crema-300 px-2 py-1 text-sm" />
                            <button type="submit" className={claseBoton("primario")} disabled={ocupado}>Guardar</button>
                            <button type="button" className={claseBoton("secundario")} onClick={() => setEditando(null)}>Cancelar</button>
                          </form>
                        ) : c.nombreComercial}
                      </td>
                      <td className="px-4 py-3">{u ? `${u.nombres} ${u.apellidos}` : "—"}</td>
                      <td className="px-4 py-3 text-tinta-media">{u?.email ?? "—"}</td>
                      <td className="px-4 py-3">{c.estado === "ACTIVO" ? "Activo" : "Suspendido"}</td>
                      <td className="px-4 py-3">
                        <div className="flex gap-2">
                          <button type="button" className={claseBoton("secundario")} disabled={ocupado} onClick={() => setEditando(c.id)}>Editar</button>
                          <button type="button" className={claseBoton("secundario")} disabled={ocupado} onClick={() => void operar(() => cambiarEstadoComerciante(c.id, c.estado !== "ACTIVO"), c.estado === "ACTIVO" ? "Comerciante suspendido: sus productos salen del catálogo." : "Comerciante reactivado.")}>
                            {c.estado === "ACTIVO" ? "Suspender" : "Reactivar"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {tabla.datos.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-tinta-suave">Aún no hay comerciantes registrados.</td></tr>}
              </tbody>
            </table>
          </div>
          <Paginacion pagina={pagina} totalPaginas={totalPaginasEstimado(pagina, tabla.datos.length, LIMITE)} alCambiar={setPagina} />
        </>
      )}
    </Contenedor>
  );
}

/** Cuentas que pueden pasar a comerciante, con un botón por fila. Sin formulario: nada más que confirmar. */
function ListaCandidatos({ candidatos, ocupado, alAsignar }: { candidatos: Perfil[]; ocupado: boolean; alAsignar: (u: Perfil) => void }) {
  if (candidatos.length === 0) {
    return <p className="text-sm text-tinta-suave">No hay cuentas activas pendientes. La persona debe crear antes su cuenta.</p>;
  }
  return (
    <ul className="divide-y divide-crema-200 rounded-xl border border-crema-200">
      {candidatos.map((u) => (
        <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-tinta">{u.nombres} {u.apellidos}</p>
            <p className="truncate text-xs text-tinta-suave">{u.email} · {u.rol === "COMERCIANTE" ? "comerciante sin perfil" : "cliente"}</p>
          </div>
          <button type="button" className={claseBoton("primario")} disabled={ocupado} onClick={() => alAsignar(u)}>
            Asignar comerciante
          </button>
        </li>
      ))}
    </ul>
  );
}
