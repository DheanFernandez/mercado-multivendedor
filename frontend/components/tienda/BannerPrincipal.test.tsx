import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BannerPrincipal, INTERVALO_CARRUSEL_MS, type MensajeBanner } from "@/components/tienda/BannerPrincipal";

const MENSAJES: MensajeBanner[] = [
  { etiqueta: "A", titulo: "Primero", texto: "uno", accion: { href: "/catalogo", texto: "Ir 1" } },
  { etiqueta: "B", titulo: "Segundo", texto: "dos", accion: { href: "#puestos", texto: "Ir 2" } },
  {
    etiqueta: "C",
    titulo: "Tercero",
    texto: "tres",
    accion: { href: "/ofertas", texto: "Ir 3" },
    foto: { src: "/editorial/banner-papas.webp", alt: "Papas nativas", credito: { autor: "Cathetovar", licencia: "CC BY 4.0", url: "https://commons.wikimedia.org/x" } },
  },
];

const titulo = () => within(screen.getByRole("region", { name: "Mensajes del mercado" })).getByRole("heading", { level: 2 });
const avanzar = (ms = INTERVALO_CARRUSEL_MS) => act(() => void vi.advanceTimersByTime(ms));

function movimientoReducido(activo: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({ matches: activo, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  vi.useFakeTimers();
  movimientoReducido(false);
});
afterEach(() => vi.useRealTimers());

describe("BannerPrincipal · carrusel (spec 007; WCAG 2.2.2)", () => {
  it("avanza solo cada 5,5 s y vuelve al primero tras el último", () => {
    render(<BannerPrincipal mensajes={MENSAJES} />);
    expect(titulo()).toHaveTextContent("Primero");
    avanzar(INTERVALO_CARRUSEL_MS - 100);
    expect(titulo()).toHaveTextContent("Primero");
    avanzar(100);
    expect(titulo()).toHaveTextContent("Segundo");
    avanzar();
    expect(titulo()).toHaveTextContent("Tercero");
    avanzar();
    expect(titulo()).toHaveTextContent("Primero");
  });

  it("«Pausar» detiene el avance y «Reanudar» lo retoma", () => {
    render(<BannerPrincipal mensajes={MENSAJES} />);
    fireEvent.click(screen.getByRole("button", { name: "Pausar el carrusel" }));
    avanzar(INTERVALO_CARRUSEL_MS * 3);
    expect(titulo()).toHaveTextContent("Primero");
    fireEvent.click(screen.getByRole("button", { name: "Reanudar el carrusel" }));
    avanzar();
    expect(titulo()).toHaveTextContent("Segundo");
  });

  it("no avanza mientras el puntero está encima ni con el foco dentro", () => {
    render(<BannerPrincipal mensajes={MENSAJES} />);
    const region = screen.getByRole("region", { name: "Mensajes del mercado" });
    fireEvent.mouseEnter(region);
    avanzar(INTERVALO_CARRUSEL_MS * 2);
    expect(titulo()).toHaveTextContent("Primero");
    fireEvent.mouseLeave(region);
    avanzar();
    expect(titulo()).toHaveTextContent("Segundo");
  });

  it("con «reducir movimiento» nunca avanza solo y oculta «Pausar»", () => {
    movimientoReducido(true);
    render(<BannerPrincipal mensajes={MENSAJES} />);
    avanzar(INTERVALO_CARRUSEL_MS * 3);
    expect(titulo()).toHaveTextContent("Primero");
    expect(screen.queryByRole("button", { name: /Pausar el carrusel/ })).toBeNull();
  });

  it("flechas, indicadores y teclado (← →)", () => {
    render(<BannerPrincipal mensajes={MENSAJES} />);
    fireEvent.click(screen.getByRole("button", { name: "Mensaje siguiente" }));
    expect(titulo()).toHaveTextContent("Segundo");
    fireEvent.click(screen.getByRole("button", { name: "Mensaje anterior" }));
    fireEvent.click(screen.getByRole("button", { name: "Mensaje anterior" }));
    expect(titulo()).toHaveTextContent("Tercero");
    fireEvent.click(screen.getByRole("button", { name: "Mostrar mensaje 1 de 3" }));
    expect(screen.getByRole("button", { name: "Mostrar mensaje 1 de 3" })).toHaveAttribute("aria-current", "true");
    fireEvent.keyDown(screen.getByRole("region", { name: "Mensajes del mercado" }), { key: "ArrowRight" });
    expect(titulo()).toHaveTextContent("Segundo");
  });

  it("solo la diapositiva visible es accesible; la foto lleva texto alternativo y crédito con licencia", () => {
    render(<BannerPrincipal mensajes={MENSAJES} />);
    expect(screen.getAllByRole("link", { name: /Ir \d/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Mostrar mensaje 3 de 3" }));
    expect(screen.getByRole("img", { name: "Papas nativas" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cathetovar, CC BY 4.0" })).toHaveAttribute("href", "https://commons.wikimedia.org/x");
  });
});
