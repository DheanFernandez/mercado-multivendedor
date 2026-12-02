"use client";

import Link from "next/link";
import { type FormEvent, Fragment, useState } from "react";
import { Acceso } from "@/components/panel/Acceso";
import type { Miga } from "@/components/NavegacionRuta";
import { rutaPanel } from "@/lib/panel";

const RUTA: Miga[] = [{ texto: "Puestos y trabajadores" }];
import { Aviso, Cargando, Contenedor, Entrada, Paginacion, Seleccion, claseBoton, totalPaginasEstimado } from "@/components/comun";
import { actualizarPuesto, asignarTrabajador, cambiarEstadoPuesto, listarComerciantes, listarPuestos, listarUsuarios, registrarPuesto, retirarTrabajador, trabajadoresDePuesto } from "@/lib/api";
import { mensajeError, useCarga } from "@/lib/hooks";

const LIMITE = 10;
const CODIGO = /^[A-Z0-9][A-Z0-9-]{0,19}$/;

export default function PanelPuestos() {
  return (
    <Acceso roles={["ADMINISTRADOR"]} titulo="Puestos" ruta={RUTA}>
      {() => <Gestion />}
    </Acceso>
  );
}

function Gestion() {
  const [filtro, setFiltro] = useState("");
  const [pagina, setPagina] = useState(1);
  const [editando, setEditando] = useState<string | null>(null);
  const [personal, setPersonal] = useState<string | null>(null);
  const comerciantes = useCarga("comerciantes", () => listarComerciantes({ limite: 100 }));
  const puestos = useCarga(`puestos|${filtro}|${pagina}`, () => listarPuestos({ comercianteId: filtro || undefined, limite: LIMITE, desplazamiento: (pagina - 1) * LIMITE }));
  const [mensaje, setMensaje] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const nombres = new Map((comerciantes.datos ?? []).map((c) => [c.id, c.nombreComercial]));
  const activos = (comerciantes.datos ?? []).filter((c) => c.estado === "ACTIVO");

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
      puestos.recargar();
    }
  }

  async function registrar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formulario = e.currentTarget;
    const d = new FormData(formulario);
    const codigo = String(d.get("codigo")).trim().toUpperCase();
    if (!CODIGO.test(codigo)) return setMensaje({ tipo: "error", texto: "El código solo admite letras, números y guiones (máximo 20), por ejemplo A-12." });
    const ok = await operar(() => registrarPuesto({ comercianteId: String(d.get("comercianteId")), codigo, nombre: String(d.get("nombre")).trim() }), `Puesto ${codigo} registrado y asignado.`);
    if (ok) formulario.reset();
  }

  async function guardar(e: FormEvent<HTMLFormElement>, id: string) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const codigo = String(d.get("codigo")).trim().toUpperCase();
    if (!CODIGO.test(codigo)) return setMensaje({ tipo: "error", texto: "El código solo admite letras, números y guiones (máximo 20)." });
    await operar(() => actualizarPuesto(id, { codigo, nombre: String(d.get("nombre")).trim(), comercianteId: String(d.get("comercianteId")) }), "Puesto actualizado.");
  }

  const error = comerciantes.error ?? puestos.error;
  return (
    <Contenedor titulo="Puestos comerciales" ruta={rutaPanel("ADMINISTRADOR", RUTA)} acciones={<Link href="/panel/comerciantes" className={claseBoton("secundario")}>Comerciantes</Link>}>
      {error && <div className="mb-4"><Aviso tipo="error">{error}</Aviso></div>}
      {mensaje && <div className="mb-4"><Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso></div>}

      <section className="mb-8 rounded-xl border border-crema-200 bg-white p-5" aria-labelledby="t-puesto">
        <h2 id="t-puesto" className="mb-4 text-lg font-medium text-tinta">Registrar puesto y asignarlo a un comerciante</h2>
        {comerciantes.datos && activos.length === 0 ? (
          <Aviso tipo="info">Primero registre un comerciante activo en <Link href="/panel/comerciantes" className="underline">Comerciantes</Link>.</Aviso>
        ) : (
          <form onSubmit={registrar} noValidate className="grid gap-3 sm:grid-cols-[2fr_1fr_2fr_auto] sm:items-end">
            <fieldset disabled={ocupado} className="contents">
              <Seleccion etiqueta="Comerciante" name="comercianteId" required defaultValue="">
                <option value="" disabled>Seleccione un comerciante</option>
                {activos.map((c) => <option key={c.id} value={c.id}>{c.nombreComercial}</option>)}
              </Seleccion>
              <Entrada etiqueta="Código" name="codigo" required maxLength={20} placeholder="A-12" />
              <Entrada etiqueta="Nombre del puesto" name="nombre" required maxLength={150} />
              <button type="submit" className={claseBoton("primario")}>{ocupado ? "Guardando…" : "Registrar"}</button>
            </fieldset>
          </form>
        )}
      </section>

      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-lg font-medium text-tinta">Puestos registrados</h2>
        <div className="w-full max-w-xs">
          <Seleccion etiqueta="Filtrar por comerciante" value={filtro} onChange={(e) => { setFiltro(e.target.value); setPagina(1); }}>
            <option value="">Todos</option>
            {(comerciantes.datos ?? []).map((c) => <option key={c.id} value={c.id}>{c.nombreComercial}</option>)}
          </Seleccion>
        </div>
      </div>
      {puestos.cargando && <Cargando />}
      {puestos.datos && (
        <>
          <div className="overflow-x-auto rounded-xl border border-crema-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-crema-200 text-xs uppercase text-tinta-suave">
                <tr><th className="px-4 py-3">Código</th><th className="px-4 py-3">Nombre</th><th className="px-4 py-3">Comerciante</th><th className="px-4 py-3">Estado</th><th className="px-4 py-3">Acciones</th></tr>
              </thead>
              <tbody className="divide-y divide-crema-200">
                {puestos.datos.map((p) =>
                  editando === p.id ? (
                    <tr key={p.id}>
                      <td colSpan={5} className="px-4 py-3">
                        <form onSubmit={(e) => guardar(e, p.id)} className="grid gap-3 sm:grid-cols-[1fr_2fr_2fr_auto_auto] sm:items-end">
                          <Entrada etiqueta="Código" name="codigo" defaultValue={p.codigo} required maxLength={20} />
                          <Entrada etiqueta="Nombre" name="nombre" defaultValue={p.nombre} required maxLength={150} />
                          <Seleccion etiqueta="Comerciante (reasignar)" name="comercianteId" defaultValue={p.comercianteId}>
                            {(comerciantes.datos ?? []).filter((c) => c.estado === "ACTIVO" || c.id === p.comercianteId).map((c) => <option key={c.id} value={c.id}>{c.nombreComercial}</option>)}
                          </Seleccion>
                          <button type="submit" className={claseBoton("primario")} disabled={ocupado}>Guardar</button>
                          <button type="button" className={claseBoton("secundario")} onClick={() => setEditando(null)}>Cancelar</button>
                        </form>
                      </td>
                    </tr>
                  ) : (
                    <Fragment key={p.id}>
                    <tr>
                      <td className="px-4 py-3 font-medium text-tinta">{p.codigo}</td>
                      <td className="px-4 py-3">{p.nombre}</td>
                      <td className="px-4 py-3">{nombres.get(p.comercianteId) ?? "—"}</td>
                      <td className="px-4 py-3">{p.estado === "ACTIVO" ? "Activo" : "Inactivo"}</td>
                      <td className="px-4 py-3">
                        <div className="flex gap-2">
                          <button type="button" className={claseBoton("secundario")} disabled={ocupado} onClick={() => setEditando(p.id)}>Editar</button>
                          <button type="button" className={claseBoton("secundario")} disabled={ocupado} onClick={() => void operar(() => cambiarEstadoPuesto(p.id, p.estado !== "ACTIVO"), p.estado === "ACTIVO" ? "Puesto desactivado: sus productos salen del catálogo." : "Puesto reactivado.")}>
                            {p.estado === "ACTIVO" ? "Desactivar" : "Reactivar"}
                          </button>
                          <button type="button" className={claseBoton("secundario")} aria-expanded={personal === p.id} aria-controls={`personal-${p.id}`} onClick={() => setPersonal(personal === p.id ? null : p.id)}>
                            Trabajadores
                          </button>
                        </div>
                      </td>
                    </tr>
                    {personal === p.id && (
                      <tr id={`personal-${p.id}`}>
                        <td colSpan={5} className="bg-crema-50 px-4 py-4">
                          <TrabajadoresDelPuesto puestoId={p.id} codigo={p.codigo} />
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  ),
                )}
                {puestos.datos.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-tinta-suave">No hay puestos registrados.</td></tr>}
              </tbody>
            </table>
          </div>
          <Paginacion pagina={pagina} totalPaginas={totalPaginasEstimado(pagina, puestos.datos.length, LIMITE)} alCambiar={setPagina} />
        </>
      )}
    </Contenedor>
  );
}

/**
 * Personal del puesto. Solo se pueden asignar cuentas ACTIVAS con el rol TRABAJADOR_PUESTO (el rol se cambia en
 * Usuarios). El backend vuelve a comprobarlo y registra qué administrador hizo la asignación.
 */
function TrabajadoresDelPuesto({ puestoId, codigo }: { puestoId: string; codigo: string }) {
  const asignados = useCarga(`trabajadores-${puestoId}`, () => trabajadoresDePuesto(puestoId));
  const usuarios = useCarga("usuarios-trabajadores", () => listarUsuarios({ limite: 100 }));
  const [elegido, setElegido] = useState("");
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const porId = new Map((usuarios.datos ?? []).map((u) => [u.id, u]));
  const idsAsignados = new Set((asignados.datos ?? []).map((a) => a.usuarioId));
  const candidatos = (usuarios.datos ?? []).filter((u) => u.rol === "TRABAJADOR_PUESTO" && u.estado === "ACTIVO" && !idsAsignados.has(u.id));

  async function operar(accion: () => Promise<unknown>, ok: string) {
    setOcupado(true);
    setAviso(null);
    try {
      await accion();
      setAviso({ tipo: "ok", texto: ok });
      setElegido("");
    } catch (err) {
      setAviso({ tipo: "error", texto: mensajeError(err) });
    } finally {
      setOcupado(false);
      asignados.recargar();
    }
  }

  const nombre = (id: string) => {
    const u = porId.get(id);
    return u ? `${u.nombres} ${u.apellidos}` : "Usuario";
  };

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold text-tinta">Trabajadores del puesto {codigo}</h3>
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
      {asignados.error && <Aviso tipo="error">{asignados.error}</Aviso>}
      {asignados.cargando ? (
        <Cargando texto="Cargando trabajadores…" />
      ) : (asignados.datos ?? []).length === 0 ? (
        <p className="text-sm text-tinta-suave">Nadie más opera en este puesto todavía.</p>
      ) : (
        <ul className="space-y-2">
          {(asignados.datos ?? []).map((a) => (
            <li key={a.usuarioId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-crema-200">
              <span className="text-sm">
                <span className="font-medium text-tinta">{nombre(a.usuarioId)}</span>{" "}
                <span className="text-tinta-suave">{porId.get(a.usuarioId)?.email}</span>
              </span>
              <button type="button" className={claseBoton("secundario")} disabled={ocupado} onClick={() => void operar(() => retirarTrabajador(puestoId, a.usuarioId), `${nombre(a.usuarioId)} ya no opera en el puesto ${codigo}.`)}>
                Retirar
              </button>
            </li>
          ))}
        </ul>
      )}
      {usuarios.datos && candidatos.length === 0 ? (
        <p className="text-sm text-tinta-suave">
          No hay cuentas de trabajador disponibles. Asigne el rol «Trabajador de puesto» en <Link href="/panel/usuarios" className="underline">Usuarios</Link>.
        </p>
      ) : (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (elegido) void operar(() => asignarTrabajador(puestoId, elegido), `${nombre(elegido)} ahora opera en el puesto ${codigo}.`);
          }}
        >
          <div className="w-full max-w-sm">
            <Seleccion etiqueta="Asignar trabajador" value={elegido} onChange={(e) => setElegido(e.target.value)} disabled={ocupado || !usuarios.datos}>
              <option value="">Seleccione una cuenta</option>
              {candidatos.map((u) => <option key={u.id} value={u.id}>{u.nombres} {u.apellidos} ({u.email})</option>)}
            </Seleccion>
          </div>
          <button type="submit" className={claseBoton("primario")} disabled={ocupado || !elegido}>Asignar</button>
        </form>
      )}
    </div>
  );
}
