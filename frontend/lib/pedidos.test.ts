import { describe, expect, it } from "vitest";
import { accionesDelPuesto, claveCheckout, clienteCancelable, olvidarClaveCheckout, pasoAlcanzado } from "./pedidos";

const almacen = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe("acciones del puesto (solo orientación: el servidor autoriza)", () => {
  it("el recojo presencial avanza: preparar → listo → entregar y cobrar el subtotal del puesto", () => {
    expect(accionesDelPuesto("ESPERANDO_PAGO", "COMERCIANTE", "7.00")[0]).toMatchObject({ estado: "EN_PREPARACION" });
    expect(accionesDelPuesto("EN_PREPARACION", "TRABAJADOR_PUESTO", "7.00")[0]).toMatchObject({ estado: "LISTO_PARA_RETIRO" });
    const entregar = accionesDelPuesto("LISTO_PARA_RETIRO", "TRABAJADOR_PUESTO", "7.00")[0]!;
    expect(entregar).toMatchObject({ estado: "ENTREGADO", texto: "Entregar y cobrar S/ 7.00" });
    expect(entregar.confirmar).toContain("cobró S/ 7.00");
  });

  it("pagado con Mercado Pago: el puesto entrega SIN cobrar y cancelar avisa de la devolución", () => {
    const [entregar] = accionesDelPuesto("LISTO_PARA_RETIRO", "COMERCIANTE", "7.00", "PAGADO_EN_LINEA");
    expect(entregar).toMatchObject({ estado: "ENTREGADO", texto: "Entregar (ya pagado en línea)" });
    expect(entregar!.texto).not.toMatch(/cobrar/);
    expect(entregar!.confirmar).toMatch(/no cobre nada/);
    expect(accionesDelPuesto("PAGO_APROBADO", "COMERCIANTE", "7.00", "PAGADO_EN_LINEA").find((a) => a.estado === "CANCELADO")!.confirmar).toMatch(/se devuelve al cliente/);
  });

  it("solo el titular cancela; cliente y administrador no tienen acciones; los estados finales tampoco", () => {
    expect(accionesDelPuesto("EN_PREPARACION", "COMERCIANTE", "1.00").map((a) => a.estado)).toEqual(["LISTO_PARA_RETIRO", "CANCELADO"]);
    expect(accionesDelPuesto("EN_PREPARACION", "TRABAJADOR_PUESTO", "1.00").map((a) => a.estado)).toEqual(["LISTO_PARA_RETIRO"]);
    expect(accionesDelPuesto("ESPERANDO_PAGO", "ADMINISTRADOR", "1.00")).toEqual([]);
    expect(accionesDelPuesto("ESPERANDO_PAGO", "CLIENTE", "1.00")).toEqual([]);
    for (const e of ["ENTREGADO", "CANCELADO", "EXPIRADO"] as const) expect(accionesDelPuesto(e, "COMERCIANTE", "1.00")).toEqual([]);
  });

  it("el cliente cancela mientras algún puesto no haya empezado; los pasos se ubican en orden", () => {
    expect(clienteCancelable(["EN_PREPARACION", "ESPERANDO_PAGO"])).toBe(true);
    expect(clienteCancelable(["EN_PREPARACION", "LISTO_PARA_RETIRO"])).toBe(false);
    expect(["ESPERANDO_PAGO", "EN_PREPARACION", "LISTO_PARA_RETIRO", "ENTREGADO"].map((e) => pasoAlcanzado(e as never))).toEqual([0, 1, 2, 3]);
  });
});

describe("clave de idempotencia del checkout", () => {
  it("se reutiliza en los reintentos y cambia tras confirmar un pedido", () => {
    const a = almacen();
    const primera = claveCheckout(a);
    expect(primera).toMatch(/^checkout:[0-9a-f-]{36}$/);
    expect(claveCheckout(a)).toBe(primera);
    olvidarClaveCheckout(a);
    expect(claveCheckout(a)).not.toBe(primera);
  });

  it("descarta una clave manipulada con caracteres no admitidos", () => {
    const a = almacen();
    a.setItem("mercado:clave-checkout", "<script>");
    expect(claveCheckout(a)).toMatch(/^checkout:/);
  });
});
