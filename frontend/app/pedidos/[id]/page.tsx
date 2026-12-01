"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Acceso } from "@/components/panel/Acceso";
import { PedidoVista } from "@/components/pedidos/PedidoVista";

/** Detalle de un pedido del cliente. El backend solo devuelve pedidos propios (otro cliente ⇒ 404). */
export default function PaginaPedido() {
  return (
    <Acceso roles={["CLIENTE"]} titulo="Mi pedido">
      {() => (
        <Suspense>
          <Contenido />
        </Suspense>
      )}
    </Acceso>
  );
}

function Contenido() {
  const { id } = useParams<{ id: string }>();
  const nuevo = useSearchParams().get("nuevo") === "1";
  return (
    <main className="flex-1 bg-white">
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <nav aria-label="Ruta de navegación" className="text-sm text-tinta-suave">
          <ol className="flex items-center gap-1.5">
            <li>
              <Link href="/pedidos" className="font-medium text-marca-700 hover:underline">
                Mis pedidos
              </Link>
            </li>
            <li aria-hidden="true">›</li>
            <li aria-current="page" className="font-medium text-tinta">
              Pedido
            </li>
          </ol>
        </nav>
        <h1 className="mb-6 mt-2 text-[1.75rem] font-extrabold leading-[1.1] tracking-[-0.02em] text-tinta sm:text-[2.25rem]">{nuevo ? "Pedido confirmado" : "Mi pedido"}</h1>
        <PedidoVista id={id} nuevo={nuevo} />
      </div>
    </main>
  );
}
