import { describe, expect, it } from "vitest";
import { MAX_LADO, MAX_SUBIDA, dimensionesDestino, optimizarImagen, prepararImagen } from "@/lib/optimizarImagen";

describe("optimizarImagen", () => {
  it("reduce al lado mayor de 1600 px conservando la proporción y no amplía imágenes pequeñas", () => {
    expect(dimensionesDestino(4000, 3000)).toEqual({ ancho: MAX_LADO, alto: 1200 });
    expect(dimensionesDestino(1080, 1920)).toEqual({ ancho: 900, alto: MAX_LADO });
    expect(dimensionesDestino(800, 600)).toEqual({ ancho: 800, alto: 600 });
  });

  it("si el navegador no puede optimizar, devuelve el archivo original (el servidor valida igual)", async () => {
    const original = new File([new Uint8Array([0xff, 0xd8, 0xff, 0x00])], "foto.jpg", { type: "image/jpeg" });
    expect(await optimizarImagen(original)).toBe(original);
  });
});

// En jsdom no existe createImageBitmap: equivale a un navegador que no puede decodificar la imagen.
describe("prepararImagen · cualquier imagen, sin rechazos innecesarios", () => {
  const archivo = (tipo: string, bytes = 8, nombre = "foto") => new File([new Uint8Array(bytes)], nombre, { type: tipo });

  it("un JPEG, PNG o WebP que ya cabe se sube tal cual cuando no hay nada que optimizar", async () => {
    for (const tipo of ["image/jpeg", "image/png", "image/webp"]) {
      const f = archivo(tipo);
      expect(await prepararImagen(f)).toBe(f);
    }
  });

  it("un archivo que no es una imagen se rechaza con un mensaje claro", async () => {
    await expect(prepararImagen(archivo("application/pdf"))).rejects.toThrow("Elija un archivo de imagen.");
    await expect(prepararImagen(archivo(""))).rejects.toThrow("Elija un archivo de imagen.");
  });

  it("un formato que el servidor no reconoce (GIF, AVIF…) y que el navegador no puede convertir se explica, no falla en silencio", async () => {
    await expect(prepararImagen(archivo("image/gif"))).rejects.toThrow(/no puede leer ese archivo como imagen/);
    await expect(prepararImagen(archivo("image/avif"))).rejects.toThrow(/JPG, PNG o WebP/);
  });

  it("una imagen compatible pero demasiado pesada, que el navegador no puede reducir, se explica", async () => {
    await expect(prepararImagen(archivo("image/jpeg", MAX_SUBIDA + 1))).rejects.toThrow(/no puede leer ese archivo/);
  });
});
