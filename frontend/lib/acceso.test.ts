import { describe, expect, it } from "vitest";
import { destinoTrasIngreso, leerModo, rutaSegura } from "./acceso";

describe("destinoTrasIngreso (acceso comprador/vendedor)", () => {
  it("«Quiero vender» lleva al panel solo si el rol del backend tiene permisos comerciales", () => {
    expect(destinoTrasIngreso("vender", "COMERCIANTE")).toEqual({ tipo: "ir", ruta: "/panel" });
    expect(destinoTrasIngreso("vender", "ADMINISTRADOR")).toEqual({ tipo: "ir", ruta: "/panel" });
    expect(destinoTrasIngreso("vender", "TRABAJADOR_PUESTO")).toEqual({ tipo: "ir", ruta: "/panel/inventario" });
  });

  it("un comprador que elige «Quiero vender» no recibe acceso al panel", () => {
    expect(destinoTrasIngreso("vender", "CLIENTE")).toEqual({ tipo: "sin-puesto" });
    expect(destinoTrasIngreso("vender", "CLIENTE", "/panel")).toEqual({ tipo: "sin-puesto" });
  });

  it("«Quiero comprar» respeta la ruta de retorno interna del comprador", () => {
    expect(destinoTrasIngreso("comprar", "CLIENTE")).toEqual({ tipo: "ir", ruta: "/" });
    expect(destinoTrasIngreso("comprar", "CLIENTE", "/carrito")).toEqual({ tipo: "ir", ruta: "/carrito" });
  });

  it("una cuenta de venta que elige «Quiero comprar» recibe un aviso con su panel", () => {
    expect(destinoTrasIngreso("comprar", "COMERCIANTE")).toEqual({ tipo: "cuenta-de-venta", panel: "/panel" });
    expect(destinoTrasIngreso("comprar", "TRABAJADOR_PUESTO")).toEqual({ tipo: "cuenta-de-venta", panel: "/panel/inventario" });
  });
});

describe("rutaSegura y leerModo", () => {
  it.each(["https://malicioso.test", "//malicioso.test", "/\t/malicioso.test", "/\n/malicioso.test", "/\\malicioso.test", "javascript:alert(1)", "", null, undefined])("rechaza %j", (v) => {
    expect(rutaSegura(v)).toBeNull();
  });
  it("acepta rutas internas", () => expect(rutaSegura("/catalogo?q=papa")).toBe("/catalogo?q=papa"));
  it("cualquier valor distinto de «vender» es «comprar»", () => {
    expect(leerModo("vender")).toBe("vender");
    expect(leerModo("VENDER")).toBe("comprar");
    expect(leerModo(null)).toBe("comprar");
  });
});
