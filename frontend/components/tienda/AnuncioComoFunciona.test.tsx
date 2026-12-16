import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnuncioComoFunciona } from "@/components/tienda/AnuncioComoFunciona";

function simularMovimiento(reducido: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((q: string) => ({ matches: reducido && q.includes("reduce"), addEventListener: vi.fn(), removeEventListener: vi.fn(), media: q })),
  );
}
const montar = async () => {
  render(<AnuncioComoFunciona />);
  await act(async () => {}); // lectura de sessionStorage y de la preferencia de movimiento tras montar
};
const visible = () => screen.getByRole("button", { name: "Ver el siguiente paso de cómo funciona" });
const avanzar = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("AnuncioComoFunciona · anuncio flotante en ciclo", () => {
  it("empieza con «¿Cómo funciona?» y, cada pocos segundos, muestra Explora, Agrega y Recoge, y vuelve a empezar", async () => {
    simularMovimiento(false);
    await montar();
    expect(visible()).toHaveTextContent("¿Cómo funciona?");
    await avanzar(4500);
    expect(visible()).toHaveTextContent("1. Explora");
    await avanzar(4500);
    expect(visible()).toHaveTextContent("2. Agrega");
    await avanzar(4500);
    expect(visible()).toHaveTextContent("3. Recoge");
    await avanzar(4500);
    expect(visible()).toHaveTextContent("¿Cómo funciona?");
  });

  it("se detiene mientras el cursor está encima y sigue al salir (WCAG 2.2.2)", async () => {
    simularMovimiento(false);
    await montar();
    const region = screen.getByRole("region", { name: "Cómo funciona" });
    fireEvent.mouseEnter(region);
    await avanzar(20_000);
    expect(visible()).toHaveTextContent("¿Cómo funciona?");
    fireEvent.mouseLeave(region);
    await avanzar(4500);
    expect(visible()).toHaveTextContent("1. Explora");
  });

  it("lectores de pantalla: la lista completa de pasos está siempre disponible, sin esperar a la rotación", async () => {
    simularMovimiento(false);
    await montar();
    const region = screen.getByRole("region", { name: "Cómo funciona" });
    expect(region).toHaveTextContent("Compra en 3 simples pasos");
    expect(region).toHaveTextContent("3. Recoge Confirma tu pedido y paga al recoger.");
    expect(document.body).not.toHaveTextContent(/delivery|a domicilio|reparto|descuento/i);
  });

  it("con movimiento reducido no avanza solo: un clic pasa al siguiente paso", async () => {
    simularMovimiento(true);
    await montar();
    await avanzar(30_000);
    expect(visible()).toHaveTextContent("¿Cómo funciona?");
    fireEvent.click(visible());
    expect(visible()).toHaveTextContent("1. Explora");
  });

  it("se puede cerrar y no vuelve a aparecer en la misma sesión", async () => {
    simularMovimiento(false);
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar el anuncio de cómo funciona" }));
    expect(screen.queryByRole("region", { name: "Cómo funciona" })).toBeNull();
    expect(sessionStorage.getItem("mercado:como-funciona-cerrado")).toBe("1");
    document.body.innerHTML = "";
    await montar();
    expect(screen.queryByRole("region", { name: "Cómo funciona" })).toBeNull();
  });
});
