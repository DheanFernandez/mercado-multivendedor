import { existsSync } from "node:fs";
import { join } from "node:path";
import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FotoCategoria } from "@/components/tienda/FotoCategoria";
import { fotoDeCategoria } from "@/components/tienda/fotosCategoria";
import type { ClaveCategoria } from "@/lib/catalogo";

/**
 * Cada categoría muestra su ilustración (public/categorias, versionada con su procedencia.json). Mientras carga, o si no
 * llega, se dibuja su icono: nunca se ve una imagen rota.
 */
const CLAVES: (ClaveCategoria | "todas")[] = ["todas", "abarrotes", "carnes", "frutas", "lacteos", "granos", "pescados", "tuberculos", "verduras", "hortalizas", "huevos", "panaderia", "otra"];
const src = (img: HTMLImageElement) => decodeURIComponent(img.getAttribute("src") ?? "");

describe("fotoDeCategoria · cada clave apunta a una imagen que existe en el repositorio", () => {
  it.each(CLAVES)("%s", (clave) => {
    expect(fotoDeCategoria(clave)).toMatch(/^\/categorias\/[a-z]+\.webp$/);
    expect(existsSync(join(process.cwd(), "public", fotoDeCategoria(clave)))).toBe(true);
  });

  it("los tipos sin imagen propia usan la de su familia", () => {
    expect(fotoDeCategoria("hortalizas")).toBe("/categorias/verduras.webp");
    expect(fotoDeCategoria("huevos")).toBe("/categorias/lacteos.webp");
    expect(fotoDeCategoria("panaderia")).toBe("/categorias/todas.webp");
    expect(fotoDeCategoria("otra")).toBe("/categorias/todas.webp");
  });
});

describe("FotoCategoria", () => {
  it.each(CLAVES)("%s: pide su imagen (decorativa) y mientras carga muestra el icono", (clave) => {
    const { container } = render(<FotoCategoria clave={clave} />);
    const foto = container.querySelector("img")!;
    expect(foto.getAttribute("alt")).toBe("");
    expect(src(foto)).toContain(fotoDeCategoria(clave));
    const icono = container.querySelector("svg");
    expect(icono).not.toBeNull();
    expect(icono!.getAttribute("aria-hidden")).toBe("true");
  });

  it("al cargar la imagen se retira el icono de respaldo", async () => {
    const { container } = render(<FotoCategoria clave="frutas" />);
    fireEvent.load(container.querySelector("img")!);
    // next/image avisa `onLoad` de forma asíncrona (después de decodificar la imagen).
    await waitFor(() => expect(container.querySelector("svg")).toBeNull());
    expect(container.querySelector("img")).not.toBeNull();
  });

  it("si la imagen no llega, se quita y queda el icono: nunca una imagen rota", () => {
    const { container } = render(<FotoCategoria clave="frutas" />);
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("svg")).not.toBeNull();
  });

  it("si la imagen ya estaba cargada (caché) al hidratar, también se retira el icono", () => {
    const original = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "complete");
    const ancho = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "naturalWidth");
    Object.defineProperty(HTMLImageElement.prototype, "complete", { configurable: true, get: () => true });
    Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", { configurable: true, get: () => 448 });
    try {
      let vista!: ReturnType<typeof render>;
      act(() => {
        vista = render(<FotoCategoria clave="carnes" />);
      });
      expect(vista.container.querySelector("svg")).toBeNull();
    } finally {
      if (original) Object.defineProperty(HTMLImageElement.prototype, "complete", original);
      else delete (HTMLImageElement.prototype as { complete?: boolean }).complete;
      if (ancho) Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", ancho);
      else delete (HTMLImageElement.prototype as { naturalWidth?: number }).naturalWidth;
    }
  });

  it("cada categoría con icono propio se distingue de las demás (respaldo no genérico)", () => {
    const trazos = CLAVES.map((c) => render(<FotoCategoria clave={c} />).container.querySelector("svg")!.innerHTML);
    expect(new Set(trazos).size).toBe(trazos.length);
  });
});
