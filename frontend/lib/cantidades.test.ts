import { describe, expect, it } from "vitest";
import {
  cantidadMinima,
  ejemploCantidad,
  esFraccionable,
  etiquetaCantidad,
  formatearCantidad,
  formatearVariacion,
  leerCantidad,
  pasoCantidad,
  restarCantidades,
  sumarCantidades,
  textoNumero,
} from "@/lib/cantidades";
import { unidadSugerida } from "@/lib/unidades";
import { situacionProducto } from "@/lib/publicacion";

describe("cantidades con su unidad", () => {
  it("Palta fuerte (kg) y Culantro (manojos), como los ve el comerciante", () => {
    expect(formatearCantidad(35.5, "KILOGRAMO")).toBe("35.5 kg");
    expect(formatearCantidad(40, "KILOGRAMO")).toBe("40 kg");
    expect(formatearCantidad(4.5, "KILOGRAMO")).toBe("4.5 kg");
    expect(formatearCantidad(20, "MANOJO")).toBe("20 manojos");
    expect(formatearCantidad(1, "MANOJO")).toBe("1 manojo");
    expect(formatearCantidad(12, "UNIDAD")).toBe("12 unidades");
    expect(formatearCantidad(2, "DOCENA")).toBe("2 docenas");
    expect(formatearCantidad(1.5, "LITRO")).toBe("1.5 L");
    expect(formatearCantidad(500, "GRAMO")).toBe("500 g");
    expect(formatearCantidad(3, undefined)).toBe("3");
  });
  it("no deja ruido de coma flotante ni decimales de más", () => {
    expect(textoNumero(0.1 + 0.2)).toBe("0.3");
    expect(textoNumero(10.5)).toBe("10.5");
    expect(textoNumero(1.75)).toBe("1.75");
    expect(textoNumero(1234.567)).toBe("1234.567");
    expect(textoNumero(0)).toBe("0");
  });
  it("variación con signo en el historial", () => {
    expect(formatearVariacion(10.5, "KILOGRAMO")).toBe("+10.5 kg");
    expect(formatearVariacion(-4.5, "KILOGRAMO")).toBe("−4.5 kg");
    expect(formatearVariacion(0, "MANOJO")).toBe("0 manojos");
  });
  it("«Cantidad en kg», «Cantidad en manojos», «Cantidad en unidades»", () => {
    expect(etiquetaCantidad("KILOGRAMO")).toBe("Cantidad en kg");
    expect(etiquetaCantidad("MANOJO")).toBe("Cantidad en manojos");
    expect(etiquetaCantidad("UNIDAD")).toBe("Cantidad en unidades");
    expect(etiquetaCantidad(undefined)).toBe("Cantidad");
    expect(ejemploCantidad("KILOGRAMO")).toMatch(/10\.5/);
  });
  it("solo el kilogramo y el litro son fraccionables; los pasos acompañan", () => {
    expect(["KILOGRAMO", "LITRO"].every(esFraccionable)).toBe(true);
    expect(["UNIDAD", "GRAMO", "DOCENA", "MANOJO", "PAQUETE", undefined].some(esFraccionable)).toBe(false);
    expect([pasoCantidad("KILOGRAMO"), cantidadMinima("KILOGRAMO")]).toEqual([0.25, 0.25]);
    expect([pasoCantidad("MANOJO"), cantidadMinima("MANOJO")]).toEqual([1, 1]);
  });
});

describe("lectura de lo que escribe la persona", () => {
  it("kilogramo: 0.25, 0.5, 1, 1.75 y 10.5 (con punto o coma)", () => {
    for (const [t, v] of [["0.25", 0.25], ["0,5", 0.5], ["1", 1], ["1.75", 1.75], [" 10,5 ", 10.5], ["0.001", 0.001]] as const) {
      expect(leerCantidad(t, "KILOGRAMO")).toEqual({ ok: true, valor: v });
    }
  });
  it("unidades indivisibles: solo enteros", () => {
    expect(leerCantidad("12", "UNIDAD")).toEqual({ ok: true, valor: 12 });
    const r = leerCantidad("1.5", "MANOJO");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.mensaje).toMatch(/manojos completas|no admite decimales/);
  });
  it("rechaza vacío, cero, negativos (salvo correcciones), más de 3 decimales y texto", () => {
    for (const t of ["", "0", "-1", "abc", "1.2345", "1..5", "1e3"]) expect(leerCantidad(t, "KILOGRAMO").ok, t).toBe(false);
    expect(leerCantidad("-2.5", "KILOGRAMO", { permitirNegativa: true })).toEqual({ ok: true, valor: -2.5 });
    expect(leerCantidad("1000001", "UNIDAD").ok).toBe(false);
  });
  it("suma y resta exactas en milésimas", () => {
    expect(sumarCantidades(0.1, 0.2)).toBe(0.3);
    expect(restarCantidades(35.5, 4.5)).toBe(31);
    expect(sumarCantidades(35.5, 10.5)).toBe(46);
    expect(restarCantidades(0.3, 0.1)).toBe(0.2);
  });
});

describe("unidad sugerida (solo una sugerencia, con las unidades que ya existen)", () => {
  it("por categoría", () => {
    expect(unidadSugerida("frutas", "Palta fuerte")).toBe("KILOGRAMO");
    expect(unidadSugerida("tuberculos", "Papa blanca")).toBe("KILOGRAMO");
    expect(unidadSugerida("verduras", "Tomate")).toBe("KILOGRAMO");
    expect(unidadSugerida("abarrotes", "Galletas")).toBe("PAQUETE");
    expect(unidadSugerida("lacteos-y-huevos", "Queso fresco")).toBe("UNIDAD");
  });
  it("por nombre del producto, antes que la categoría", () => {
    expect(unidadSugerida("verduras", "Culantro")).toBe("MANOJO");
    expect(unidadSugerida("verduras", "Lechuga")).toBe("UNIDAD");
    expect(unidadSugerida("lacteos-y-huevos", "Huevos de granja")).toBe("UNIDAD");
    expect(unidadSugerida("lacteos-y-huevos", "Huevos (docena)")).toBe("DOCENA");
    expect(unidadSugerida("abarrotes", "Arroz extra")).toBe("KILOGRAMO");
    expect(unidadSugerida("abarrotes", "Aceite vegetal")).toBe("UNIDAD"); // no existe «botella»: unidad + presentación
    expect(unidadSugerida("abarrotes", "Leche evaporada")).toBe("LITRO");
  });
  it("sin información, no sugiere", () => {
    expect(unidadSugerida(undefined, "")).toBeNull();
    expect(unidadSugerida("otra", "Cosa")).toBeNull();
  });
});

describe("situación del producto: borrador, oculto, publicado y agotado", () => {
  it("«Agotado» es publicado sin existencias; «Oculto» no es «Agotado»", () => {
    expect(situacionProducto("BORRADOR", 10).clave).toBe("BORRADOR");
    expect(situacionProducto("DESACTIVADO", 10).clave).toBe("OCULTO");
    expect(situacionProducto("DESACTIVADO", 0).clave).toBe("OCULTO");
    expect(situacionProducto("PUBLICADO", 35.5).clave).toBe("PUBLICADO");
    expect(situacionProducto("PUBLICADO", 0).clave).toBe("AGOTADO");
    expect(situacionProducto("PUBLICADO", null).clave).toBe("PUBLICADO"); // aún no se conocen las existencias
  });
});
