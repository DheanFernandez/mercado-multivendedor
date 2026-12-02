import { describe, expect, it } from "vitest";
import { MAX_LADO, dimensionesDestino, optimizarImagen } from "@/lib/optimizarImagen";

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
