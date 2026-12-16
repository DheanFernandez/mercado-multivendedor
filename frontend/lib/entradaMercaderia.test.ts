import { describe, expect, it } from "vitest";
import { convertirEntrada, etiquetaContenido, etiquetaEntrada, opcionesDeEntrada } from "@/lib/cantidades";

const claves = (u: string) => opcionesDeEntrada(u).map((o) => o.clave);

describe("opcionesDeEntrada · formas de contar según la unidad del producto", () => {
  it("por unidad, docena, manojo o paquete: unidad propia, cientos, cajas y sacos", () => {
    for (const u of ["UNIDAD", "DOCENA", "MANOJO", "PAQUETE"]) expect(claves(u)).toEqual(["BASE", "CIENTO", "CAJA", "SACO"]);
    expect(opcionesDeEntrada("UNIDAD").map((o) => o.etiqueta)).toEqual(["Unidades", "Cientos", "Cajas", "Sacos"]);
  });
  it("por kg o litro: la unidad propia, cajas y sacos (sin cientos)", () => {
    expect(claves("KILOGRAMO")).toEqual(["BASE", "CAJA", "SACO"]);
    expect(opcionesDeEntrada("KILOGRAMO")[0]!.etiqueta).toBe("Kg");
    expect(claves("LITRO")).toEqual(["BASE", "CAJA", "SACO"]);
  });
  it("por gramo: gramos, kg, cajas y sacos", () => {
    expect(opcionesDeEntrada("GRAMO").map((o) => o.etiqueta)).toEqual(["Gramos", "Kg", "Cajas", "Sacos"]);
  });
  it("solo cajas y sacos piden cuánto trae cada uno", () => {
    expect(opcionesDeEntrada("UNIDAD").filter((o) => o.contenedor).map((o) => o.clave)).toEqual(["CAJA", "SACO"]);
  });
  it("etiquetas de los campos", () => {
    expect(etiquetaEntrada("BASE", "UNIDAD")).toBe("Cantidad en unidades");
    expect(etiquetaEntrada("CAJA", "UNIDAD")).toBe("Cantidad en cajas");
    expect(etiquetaEntrada("CIENTO", "UNIDAD")).toBe("Cantidad en cientos");
    expect(etiquetaContenido("SACO", "KILOGRAMO")).toBe("Cada saco trae (kg)");
    expect(etiquetaContenido("CAJA", "UNIDAD")).toBe("Cada caja trae (unidades)");
  });
});

describe("convertirEntrada · el servidor siempre recibe la cantidad en la unidad del producto", () => {
  it("la unidad propia pasa sin cambios (con coma o punto)", () => {
    expect(convertirEntrada("10,5", "BASE", "", "KILOGRAMO")).toEqual({ ok: true, total: 10.5, detalle: "" });
    expect(convertirEntrada("12", "BASE", "", "UNIDAD")).toEqual({ ok: true, total: 12, detalle: "" });
  });
  it("cientos: 2 cientos son 200", () => {
    expect(convertirEntrada("2", "CIENTO", "", "UNIDAD")).toEqual({ ok: true, total: 200, detalle: "2 cientos" });
    expect(convertirEntrada("1", "CIENTO", "", "UNIDAD")).toEqual({ ok: true, total: 100, detalle: "1 ciento" });
  });
  it("cajas y sacos: cantidad × lo que trae cada uno", () => {
    expect(convertirEntrada("3", "CAJA", "50", "UNIDAD")).toEqual({ ok: true, total: 150, detalle: "3 cajas × 50 unidades" });
    expect(convertirEntrada("1", "SACO", "25", "KILOGRAMO")).toEqual({ ok: true, total: 25, detalle: "1 saco × 25 kg" });
    expect(convertirEntrada("4", "SACO", "12,5", "KILOGRAMO")).toEqual({ ok: true, total: 50, detalle: "4 sacos × 12.5 kg" });
  });
  it("sin errores de coma flotante", () => {
    expect(convertirEntrada("3", "SACO", "0.1", "KILOGRAMO")).toMatchObject({ ok: true, total: 0.3 });
  });
  it("kg en un producto por gramo: 1.5 kg son 1500 g", () => {
    expect(convertirEntrada("1,5", "KILO", "", "GRAMO")).toEqual({ ok: true, total: 1500, detalle: "1.5 kg" });
    expect(convertirEntrada("0.001", "KILO", "", "GRAMO")).toMatchObject({ ok: true, total: 1 });
  });
  it("exige lo que trae cada caja o saco", () => {
    const r = convertirEntrada("3", "CAJA", "", "UNIDAD");
    expect(r).toEqual({ ok: false, mensaje: "Escriba cuántas unidades trae cada caja." });
    expect(convertirEntrada("3", "SACO", "  ", "KILOGRAMO")).toMatchObject({ ok: false });
  });
  it("las cajas, los sacos y los cientos se cuentan enteros (no hay media caja)", () => {
    expect(convertirEntrada("1.5", "CAJA", "10", "UNIDAD")).toMatchObject({ ok: false });
    expect(convertirEntrada("2.5", "CIENTO", "", "UNIDAD")).toMatchObject({ ok: false });
  });
  it("lo que trae cada caja respeta la unidad: enteros por unidad, decimales por kg", () => {
    expect(convertirEntrada("2", "CAJA", "10.5", "UNIDAD")).toMatchObject({ ok: false });
    expect(convertirEntrada("2", "CAJA", "10.5", "KILOGRAMO")).toMatchObject({ ok: true, total: 21 });
  });
  it("rechaza cero, vacío, texto y totales demasiado grandes", () => {
    expect(convertirEntrada("", "BASE", "", "UNIDAD")).toMatchObject({ ok: false });
    expect(convertirEntrada("0", "CAJA", "10", "UNIDAD")).toMatchObject({ ok: false });
    expect(convertirEntrada("abc", "SACO", "10", "KILOGRAMO")).toMatchObject({ ok: false });
    expect(convertirEntrada("10000", "CAJA", "1000", "UNIDAD")).toMatchObject({ ok: false });
    expect(convertirEntrada("20000", "CIENTO", "", "UNIDAD")).toMatchObject({ ok: false });
  });
});
