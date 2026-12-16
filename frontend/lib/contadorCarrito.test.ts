import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ supabase: () => ({ auth: { getSession: () => Promise.resolve({ data: { session: { access_token: "t" } } }) } }) }));

import { actualizarCantidadCarrito, agregarAlCarrito, confirmarPedido, obtenerCarrito, quitarDelCarrito, vaciarCarrito } from "@/lib/api";
import { publicarCantidad, reiniciarContador, useContadorCarrito } from "@/lib/contadorCarrito";

const carrito = (totalProductos: number) => ({ puestos: [], total: "0.00", totalProductos, requiereRevision: false });
const responder = (cuerpo: unknown) => vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(cuerpo), { status: 200, headers: { "content-type": "application/json" } })));

beforeEach(() => reiniciarContador());
afterEach(() => vi.unstubAllGlobals());

describe("contador del carrito (estado compartido)", () => {
  it("empieza sin total; la primera cifra no anima y solo anima cuando el total sube", () => {
    const { result } = renderHook(() => useContadorCarrito());
    expect(result.current).toEqual({ cantidad: null, pulso: 0 });
    act(() => publicarCantidad(2));
    expect(result.current).toEqual({ cantidad: 2, pulso: 0 });
    act(() => publicarCantidad(5));
    expect(result.current).toEqual({ cantidad: 5, pulso: 1 });
    act(() => publicarCantidad(5)); // igual: ni cambia ni anima
    expect(result.current).toEqual({ cantidad: 5, pulso: 1 });
    act(() => publicarCantidad(1)); // baja: sin animación
    expect(result.current).toEqual({ cantidad: 1, pulso: 1 });
  });
  it("normaliza el total (entero, nunca negativo) y se puede olvidar al cerrar sesión", () => {
    const { result } = renderHook(() => useContadorCarrito());
    act(() => publicarCantidad(-3));
    expect(result.current.cantidad).toBe(0);
    act(() => publicarCantidad(2.9));
    expect(result.current.cantidad).toBe(2);
    act(() => reiniciarContador());
    expect(result.current).toEqual({ cantidad: null, pulso: 0 });
  });
});

describe("las llamadas del carrito alimentan el contador", () => {
  it("obtener (sin animar), agregar (sube → anima), cambiar, quitar y vaciar", async () => {
    const { result } = renderHook(() => useContadorCarrito());
    responder(carrito(2)); await act(() => obtenerCarrito());
    expect(result.current).toEqual({ cantidad: 2, pulso: 0 });
    responder(carrito(3)); await act(() => agregarAlCarrito("p1", 1));
    expect(result.current).toEqual({ cantidad: 3, pulso: 1 });
    responder(carrito(6)); await act(() => actualizarCantidadCarrito("p1", 4));
    expect(result.current).toEqual({ cantidad: 6, pulso: 2 });
    responder(carrito(2)); await act(() => quitarDelCarrito("p1"));
    expect(result.current).toEqual({ cantidad: 2, pulso: 2 });
    responder(carrito(0)); await act(() => vaciarCarrito());
    expect(result.current.cantidad).toBe(0);
  });
  it("si la llamada falla, el contador no cambia", async () => {
    const { result } = renderHook(() => useContadorCarrito());
    act(() => publicarCantidad(4));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ mensaje: "Sin stock" }), { status: 409, headers: { "content-type": "application/json" } })));
    await act(async () => { await agregarAlCarrito("p1", 1).catch(() => undefined); });
    expect(result.current.cantidad).toBe(4);
  });
  it("confirmar el pedido consume el carrito: el total pasa a 0", async () => {
    const { result } = renderHook(() => useContadorCarrito());
    act(() => publicarCantidad(3));
    responder({ id: "x", codigo: "PED-1", subpedidos: [] });
    await act(() => confirmarPedido({ claveIdempotencia: "k", totalEsperado: "10.00" }));
    expect(result.current.cantidad).toBe(0);
  });
});
