"use client";

import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { NavegacionRuta } from "@/components/NavegacionRuta";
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
  const parametros = useSearchParams();
  const nuevo = parametros.get("nuevo") === "1";
  // «pago=retorno»: vuelve del checkout de Mercado Pago. Solo dispara una CONSULTA al backend; no prueba ningún pago.
  const retornoPago = parametros.get("pago") === "retorno";
  const errorPago = parametros.get("pago") === "error" ? "El pedido quedó registrado, pero no se pudo abrir Mercado Pago. Puede intentarlo de nuevo o pagar al recoger." : null;
  return (
    <main className="flex-1 bg-white">
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <NavegacionRuta ruta={[{ texto: "Mis pedidos", href: "/pedidos" }, { texto: "Pedido" }]} />
        <h1 className="mb-6 mt-2 text-[1.75rem] font-extrabold leading-[1.1] tracking-[-0.02em] text-tinta sm:text-[2.25rem]">{nuevo ? "Pedido confirmado" : "Mi pedido"}</h1>
        <PedidoVista id={id} nuevo={nuevo} retornoPago={retornoPago} errorPago={errorPago} />
      </div>
    </main>
  );
}
