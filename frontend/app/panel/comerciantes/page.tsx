"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { Acceso } from "@/components/panel/Acceso";
import type { Miga } from "@/components/NavegacionRuta";
import { rutaPanel } from "@/lib/panel";

const RUTA: Miga[] = [{ texto: "Comerciantes" }];
import { Aviso, Cargando, Contenedor, Entrada, Paginacion, Seleccion, claseBoton, totalPaginasEstimado } from "@/components/comun";
import { actualizarComerciante, cambiarEstadoComerciante, cambiarRolUsuario, invitarUsuario, listarComerciantes, listarUsuarios, registrarComerciante, registrarPuesto } from "@/lib/api";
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
        <section className={tarjeta} aria-labelledby="t-alta">
          <h2 id="t-alta" className="mb-1 text-lg font-medium text-tinta">Dar de alta a un comerciante con cuenta</h2>
          <p className="mb-4 text-sm text-tinta-suave">
            La persona crea antes su cuenta en «Crear cuenta». Aquí recibe el rol Comerciante (sin permisos de administración), su perfil comercial y su primer puesto.
          </p>
          <AltaGuiada candidatos={candidatos} alTerminar={(m) => { setMensaje(m); recargar(); }} />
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

type AvisoAlta = { tipo: "ok" | "error"; texto: string };

/**
 * Alta en un paso: rol COMERCIANTE (si hace falta) → perfil comercial → primer puesto. Cada paso lo autoriza el servidor
 * (solo un administrador). Si un paso falla, informa de lo que sí quedó hecho para completarlo sin duplicar nada.
 */
function AltaGuiada({ candidatos, alTerminar }: { candidatos: Perfil[]; alTerminar: (m: AvisoAlta) => void }) {
  const [busqueda, setBusqueda] = useState("");
  const [usuarioId, setUsuarioId] = useState("");
  const [datos, setDatos] = useState({ nombreComercial: "", codigo: "", nombrePuesto: "" });
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const q = busqueda.trim().toLowerCase();
  const filtrados = q ? candidatos.filter((u) => `${u.nombres} ${u.apellidos} ${u.email}`.toLowerCase().includes(q)) : candidatos;
  const elegido = candidatos.find((u) => u.id === usuarioId);
  const codigo = datos.codigo.trim().toUpperCase();

  function revisar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!elegido) return setError("Elija la cuenta de la persona.");
    if (!datos.nombreComercial.trim()) return setError("El nombre comercial es obligatorio.");
    if (!/^[A-Z0-9-]{1,20}$/.test(codigo)) return setError("El código del puesto admite letras, números y guiones (máximo 20).");
    if (!datos.nombrePuesto.trim()) return setError("El nombre del puesto es obligatorio.");
    setConfirmando(true);
  }

  async function darDeAlta() {
    if (!elegido) return;
    setOcupado(true);
    setError(null);
    const hecho: string[] = [];
    const nombre = datos.nombreComercial.trim();
    try {
      if (elegido.rol !== "COMERCIANTE") {
        await cambiarRolUsuario(elegido.id, "COMERCIANTE");
        hecho.push("rol Comerciante asignado");
      }
      const comerciante = await registrarComerciante({ usuarioId: elegido.id, nombreComercial: nombre });
      hecho.push("perfil comercial registrado");
      await registrarPuesto({ comercianteId: comerciante.id, codigo, nombre: datos.nombrePuesto.trim() });
      setDatos({ nombreComercial: "", codigo: "", nombrePuesto: "" });
      setUsuarioId("");
      setBusqueda("");
      setConfirmando(false);
      alTerminar({ tipo: "ok", texto: `Alta completa: ${nombre} ya puede entrar como comerciante y gestionar el puesto ${codigo}.` });
    } catch (err) {
      const parcial = hecho.length ? ` Quedó hecho: ${hecho.join(" y ")}. Complete el resto desde «Puestos».` : "";
      setError(`${mensajeError(err)}${parcial}`);
      setConfirmando(false);
      if (hecho.length) alTerminar({ tipo: "error", texto: `Alta incompleta: ${hecho.join(" y ")}.` });
    } finally {
      setOcupado(false);
    }
  }

  if (candidatos.length === 0) {
    return <p className="text-sm text-tinta-suave">No hay cuentas activas pendientes. La persona debe crear antes su cuenta.</p>;
  }

  return (
    <form onSubmit={revisar} noValidate className="grid gap-3">
      <fieldset disabled={ocupado || confirmando} className="contents">
        <Entrada etiqueta="Buscar por nombre o correo" name="busqueda" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} autoComplete="off" />
        <Seleccion etiqueta="Cuenta" name="usuarioId" required value={usuarioId} onChange={(e) => setUsuarioId(e.target.value)}>
          <option value="" disabled>{filtrados.length ? `Elija una cuenta (${filtrados.length})` : "Ninguna coincide"}</option>
          {filtrados.map((u) => <option key={u.id} value={u.id}>{u.nombres} {u.apellidos} · {u.email}{u.rol === "COMERCIANTE" ? " (comerciante sin perfil)" : ""}</option>)}
        </Seleccion>
        <Entrada etiqueta="Nombre comercial" name="nombreComercial" required maxLength={150} value={datos.nombreComercial} onChange={(e) => setDatos({ ...datos, nombreComercial: e.target.value })} />
        <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
          <Entrada etiqueta="Código del puesto" name="codigo" required maxLength={20} value={datos.codigo} onChange={(e) => setDatos({ ...datos, codigo: e.target.value })} placeholder="B-12" />
          <Entrada etiqueta="Nombre del puesto" name="nombrePuesto" required maxLength={150} value={datos.nombrePuesto} onChange={(e) => setDatos({ ...datos, nombrePuesto: e.target.value })} />
        </div>
        {!confirmando && <div><button type="submit" className={claseBoton("primario")}>Revisar alta</button></div>}
      </fieldset>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {confirmando && elegido && (
        <div role="group" aria-label="Confirmar alta" className="space-y-3 rounded-xl bg-marca-50 p-4 text-sm text-tinta">
          <p>
            <strong>{elegido.nombres} {elegido.apellidos}</strong> ({elegido.email}) podrá publicar productos, cambiar precios, registrar inventario y atender pedidos
            {" "}<strong>solo</strong> del puesto <strong>{codigo}</strong> de «{datos.nombreComercial.trim()}». No tendrá permisos de administración.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={claseBoton("primario")} disabled={ocupado} onClick={() => void darDeAlta()}>{ocupado ? "Dando de alta…" : "Dar de alta"}</button>
            <button type="button" className={claseBoton("secundario")} disabled={ocupado} onClick={() => setConfirmando(false)}>Corregir</button>
          </div>
        </div>
      )}
    </form>
  );
}
