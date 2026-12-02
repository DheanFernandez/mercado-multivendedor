"use client";

import Link from "next/link";
import { Acceso } from "@/components/panel/Acceso";
import { Aviso, Cargando, Contenedor } from "@/components/comun";
import { type ComponentType } from "react";
import { IconoBolsa, IconoCanasta, IconoCuadricula, IconoEtiqueta, IconoMas, IconoTienda, IconoUsuario, IconoVisto } from "@/components/iconos";
import { listarPedidosRecibidos, listarPuestos } from "@/lib/api";
import { useCarga } from "@/lib/hooks";
import type { Perfil, Rol } from "@/lib/tipos";

const ROLES: Rol[] = ["COMERCIANTE", "TRABAJADOR_PUESTO", "ADMINISTRADOR"];

type Icono = ComponentType<{ className?: string }>;
interface Seccion { href: string; titulo: string; texto: string; icono: Icono }

/** Las secciones solo orientan: cada operación la vuelve a autorizar el backend con el rol y la propiedad del puesto. */
const SECCIONES: Record<Exclude<Rol, "CLIENTE">, Seccion[]> = {
  ADMINISTRADOR: [
    { href: "/panel/comerciantes", titulo: "Comerciantes", texto: "Registre comercios, edite su nombre y suspéndalos o reactívelos.", icono: IconoTienda },
    { href: "/panel/puestos", titulo: "Puestos y trabajadores", texto: "Registre puestos, asígnelos a su comerciante y gestione quién trabaja en cada uno.", icono: IconoCuadricula },
    { href: "/panel/usuarios", titulo: "Usuarios y permisos", texto: "Invite cuentas, cambie su rol y desactive el acceso.", icono: IconoUsuario },
    { href: "/panel/categorias", titulo: "Categorías", texto: "Cree y ordene las categorías que usan todos los puestos.", icono: IconoEtiqueta },
    { href: "/panel/productos", titulo: "Productos", texto: "Supervise los productos de todos los puestos y quite del catálogo los que no correspondan.", icono: IconoCanasta },
    { href: "/panel/inventario", titulo: "Inventario", texto: "Consulte existencias y movimientos de todos los puestos (solo lectura).", icono: IconoVisto },
    { href: "/panel/pedidos", titulo: "Pedidos", texto: "Consulte los pedidos de todos los puestos y su avance (solo lectura).", icono: IconoBolsa },
  ],
  COMERCIANTE: [
    { href: "/panel/pedidos", titulo: "Pedidos", texto: "Prepare los pedidos recibidos, avise cuando estén listos y regístrelos al entregar y cobrar.", icono: IconoBolsa },
    { href: "/panel/productos", titulo: "Mis productos", texto: "Publique productos y actualice precios y fotografías.", icono: IconoCanasta },
    { href: "/panel/inventario", titulo: "Inventario", texto: "Registre ingresos, devoluciones y ajustes de stock.", icono: IconoVisto },
    { href: "/panel/productos/nuevo", titulo: "Nuevo producto", texto: "Agregue un producto a uno de sus puestos.", icono: IconoMas },
  ],
  TRABAJADOR_PUESTO: [
    { href: "/panel/pedidos", titulo: "Pedidos", texto: "Prepare los pedidos de sus puestos y regístrelos al entregar y cobrar.", icono: IconoBolsa },
    { href: "/panel/inventario", titulo: "Inventario", texto: "Registre ingresos, devoluciones y ajustes en los puestos que tiene asignados.", icono: IconoVisto },
  ],
};

const TITULO: Record<Exclude<Rol, "CLIENTE">, string> = {
  ADMINISTRADOR: "Administración del mercado",
  COMERCIANTE: "Mi puesto",
  TRABAJADOR_PUESTO: "Mi turno",
};

export default function PanelInicio() {
  return (
    <Acceso roles={ROLES} titulo="Panel">
      {(perfil) => <Inicio perfil={perfil} />}
    </Acceso>
  );
}

function Inicio({ perfil }: { perfil: Perfil }) {
  const rol = perfil.rol as Exclude<Rol, "CLIENTE">;
  return (
    <Contenedor titulo={TITULO[rol]} descripcion={`Hola, ${perfil.nombres}. ${rol === "ADMINISTRADOR" ? "Gestione comercios, puestos y cuentas del mercado." : "Esto es lo que espera hoy en sus puestos."}`}>
      {rol !== "ADMINISTRADOR" && <MisPuestos rol={rol} />}
      <ResumenPedidos rol={rol} />
      <h2 className="mb-3 mt-10 text-lg font-bold tracking-[-0.01em] text-tinta">{rol === "ADMINISTRADOR" ? "Gestión" : "Accesos"}</h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {SECCIONES[rol].map((s) => {
          const Icono = s.icono;
          return (
            <li key={s.href}>
              <Link
                href={s.href}
                className="group flex h-full items-start gap-4 rounded-2xl bg-white p-4 ring-1 ring-crema-200 transition-[transform,box-shadow] duration-150 ease-[var(--ease-salida)] hover:shadow-tarjeta active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 motion-reduce:active:scale-100 sm:p-5"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-marca-50 text-marca-700 transition-colors duration-150 group-hover:bg-marca-100">
                  <Icono className="h-5 w-5" />
                </span>
                <span className="min-w-0">
                  <span className="block font-bold text-tinta">{s.titulo}</span>
                  <span className="mt-0.5 block text-sm leading-snug text-tinta-suave">{s.texto}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Contenedor>
  );
}

/** Puestos en los que opera la cuenta (el backend filtra por titularidad o por asignación). */
function MisPuestos({ rol }: { rol: "COMERCIANTE" | "TRABAJADOR_PUESTO" }) {
  const puestos = useCarga("mis-puestos", () => listarPuestos({ limite: 100 }));
  if (puestos.cargando) return <Cargando texto="Cargando sus puestos…" />;
  if (puestos.error) return <div className="mb-6"><Aviso tipo="error">{puestos.error}</Aviso></div>;
  const lista = puestos.datos ?? [];
  if (lista.length === 0) {
    return (
      <div className="mb-6">
        <Aviso tipo="info">
          {rol === "TRABAJADOR_PUESTO"
            ? "Todavía no tiene puestos asignados. Pida a la administración del mercado que lo asigne a un puesto."
            : "Todavía no tiene puestos registrados. La administración del mercado debe registrar su puesto."}
        </Aviso>
      </div>
    );
  }
  return (
    <section aria-labelledby="mis-puestos" className="mb-8">
      <h2 id="mis-puestos" className="mb-3 text-sm font-semibold text-tinta-media">
        {rol === "TRABAJADOR_PUESTO" ? "Puestos asignados" : "Sus puestos"}
      </h2>
      <ul className="flex flex-wrap gap-2">
        {lista.map((p) => (
          <li key={p.id} className="flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-sm ring-1 ring-crema-200">
            <span className="font-bold text-tinta">{p.codigo}</span>
            <span className="text-tinta-media">{p.nombre}</span>
            {p.estado !== "ACTIVO" && <span className="text-xs text-red-700">inactivo</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Cifras de la cola de pedidos, leídas de la misma API que el panel de pedidos (el backend ya limita cada cuenta a sus
 * puestos; el administrador ve todos). Cada cifra lleva a la cola de pedidos.
 */
function ResumenPedidos({ rol }: { rol: Exclude<Rol, "CLIENTE"> }) {
  const porAtender = useCarga("resumen-activos", () => listarPedidosRecibidos({ estado: "ACTIVOS", limite: 1 }));
  const listos = useCarga("resumen-listos", () => listarPedidosRecibidos({ estado: "LISTO_PARA_RETIRO", limite: 1 }));
  const entregados = useCarga("resumen-entregados", () => listarPedidosRecibidos({ estado: "ENTREGADO", limite: 1 }));
  const cifras = [
    { texto: "Por atender", valor: porAtender.datos?.total, destacada: true, nota: rol === "ADMINISTRADOR" ? "En todos los puestos" : "Empiece por el más antiguo" },
    { texto: "Listos para recoger", valor: listos.datos?.total, destacada: false, nota: "Esperan al cliente" },
    { texto: "Entregados", valor: entregados.datos?.total, destacada: false, nota: "Cobrados en el puesto" },
  ];
  if (porAtender.error) return <Aviso tipo="error">{porAtender.error}</Aviso>;
  return (
    <section aria-labelledby="t-resumen">
      <h2 id="t-resumen" className="sr-only">Resumen de pedidos</h2>
      <ul className="grid grid-cols-3 gap-2 sm:gap-3">
        {cifras.map((c) => (
          <li key={c.texto}>
            <Link
              href="/panel/pedidos"
              className={`flex h-full flex-col rounded-2xl p-3 sm:p-5 transition-[transform,background-color] duration-150 ease-[var(--ease-salida)] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 focus-visible:ring-offset-2 motion-reduce:active:scale-100 ${
                c.destacada ? "bg-marca-700 text-white hover:bg-marca-800" : "bg-crema-100 text-tinta hover:bg-crema-200"
              }`}
            >
              <span className={`text-xs font-semibold leading-tight sm:text-sm ${c.destacada ? "text-marca-50" : "text-tinta-media"}`}>{c.texto}</span>
              <span className="mt-auto pt-2 text-[2rem] font-extrabold leading-none tabular-nums tracking-[-0.03em] sm:text-[2.5rem]" aria-live="polite">
                {c.valor ?? "–"}
              </span>
              <span className={`mt-2 hidden text-xs sm:block ${c.destacada ? "text-marca-100" : "text-tinta-suave"}`}>{c.nota}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
