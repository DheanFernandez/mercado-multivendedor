import { describe, expect, it } from "vitest";
import { buscarIndicioDeIA } from "@/lib/origenImagen";

const bytes = (t: string) => new TextEncoder().encode(t).buffer as ArrayBuffer;

describe("indicios de imagen generada con IA", () => {
  it("detecta el metadato IPTC de medio algorítmico y las marcas de herramientas generativas", () => {
    expect(buscarIndicioDeIA(bytes("<x:xmpmeta>…digitalsourcetype/trainedAlgorithmicMedia…</x:xmpmeta>"))).toBe("trainedalgorithmicmedia");
    expect(buscarIndicioDeIA(bytes("parameters Steps: 20, Negative prompt: blurry"))).toBe("negative prompt");
    expect(buscarIndicioDeIA(bytes("Midjourney Job ID: 1234"))).toBe("midjourney");
    expect(buscarIndicioDeIA(bytes("Шедеврум"))).not.toBeNull();
  });
  it("una fotografía sin esas marcas no se señala", () => {
    expect(buscarIndicioDeIA(bytes("Exif\0\0Canon EOS 80D 2026:11:30 palta fuerte"))).toBeNull();
    expect(buscarIndicioDeIA(new ArrayBuffer(2048))).toBeNull();
  });
});
