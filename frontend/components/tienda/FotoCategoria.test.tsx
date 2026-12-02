import { fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FotoCategoria, usarFotosLocales } from "@/components/tienda/FotoCategoria";
import type { ClaveCategoria } from "@/lib/catalogo";

/**
 * Producción NO lleva fotografías de categoría (derechos sin confirmar, carpeta ignorada por Git): cada categoría se dibuja con
 * su icono. Las fotos locales solo aparecen en desarrollo y se retiran solas si el archivo no existe en el equipo.
 */
const CLAVES: (ClaveCategoria | "todas")[] = ["todas", "abarrotes", "carnes", "frutas", "lacteos", "granos", "pescados", "tuberculos", "verduras", "hortalizas", "huevos", "panaderia", "otra"];

afterEach(() => vi.unstubAllEnvs());

describe("usarFotosLocales", () => {
  it("solo en desarrollo, y se apaga con NEXT_PUBLIC_FOTOS_CATEGORIA_LOCALES=0", () => {
    expect(usarFotosLocales({ NODE_ENV: "development" })).toBe(true);
    expect(usarFotosLocales({ NODE_ENV: "development", NEXT_PUBLIC_FOTOS_CATEGORIA_LOCALES: "0" })).toBe(false);
  });
  it("NUNCA en producción ni en pruebas, aunque se pida con la variable", () => {
    expect(usarFotosLocales({ NODE_ENV: "production" })).toBe(false);
    expect(usarFotosLocales({ NODE_ENV: "production", NEXT_PUBLIC_FOTOS_CATEGORIA_LOCALES: "1" })).toBe(false);
    expect(usarFotosLocales({ NODE_ENV: "test" })).toBe(false);
    expect(usarFotosLocales({})).toBe(false);
  });
});

describe("FotoCategoria en producción (sin fotografías)", () => {
  it.each(CLAVES)("%s: dibuja su icono decorativo y no pide ninguna imagen", (clave) => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_FOTOS_CATEGORIA_LOCALES", "1");
    const { container } = render(<FotoCategoria clave={clave} />);
    const icono = container.querySelector("svg");
    expect(icono).not.toBeNull();
    expect(icono!.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector("img")).toBeNull();
    expect(container.innerHTML).not.toContain("categorias/");
  });

  it("cada categoría con icono propio se distingue de las demás (no es un icono genérico repetido)", () => {
    vi.stubEnv("NODE_ENV", "production");
    const trazos = CLAVES.map((c) => render(<FotoCategoria clave={c} />).container.querySelector("svg")!.innerHTML);
    expect(new Set(trazos).size).toBe(trazos.length);
  });
});

describe("FotoCategoria en desarrollo local", () => {
  it("superpone la foto local al icono y la retira sola si el archivo no existe", () => {
    vi.stubEnv("NODE_ENV", "development");
    const { container } = render(<FotoCategoria clave="frutas" />);
    const foto = container.querySelector("img");
    expect(foto).not.toBeNull();
    expect(foto!.getAttribute("alt")).toBe("");
    expect(decodeURIComponent(foto!.getAttribute("src") ?? "")).toContain("/categorias/frutas.webp");
    fireEvent.error(foto!);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("svg")).not.toBeNull();
  });

  it("con NEXT_PUBLIC_FOTOS_CATEGORIA_LOCALES=0 muestra solo el icono", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_FOTOS_CATEGORIA_LOCALES", "0");
    expect(render(<FotoCategoria clave="frutas" />).container.querySelector("img")).toBeNull();
  });
});
