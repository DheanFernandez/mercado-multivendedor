import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NavegacionRuta } from "@/components/NavegacionRuta";
import { RAIZ_PANEL, rutaPanel } from "@/lib/panel";

describe("rutaPanel", () => {
  it("la raíz depende del rol y siempre enlaza a /panel", () => {
    expect(rutaPanel("COMERCIANTE", [{ texto: "Pedidos" }])).toEqual([{ texto: "Mi puesto", href: "/panel" }, { texto: "Pedidos" }]);
    expect(rutaPanel("TRABAJADOR_PUESTO", [])[0]).toEqual({ texto: RAIZ_PANEL.TRABAJADOR_PUESTO, href: "/panel" });
    expect(rutaPanel("ADMINISTRADOR", [])[0]!.texto).toBe("Administración");
  });
  it("sin rol (cargando) o con rol de cliente, la raíz se llama «Panel»", () => {
    expect(rutaPanel(undefined, [])[0]).toEqual({ texto: "Panel", href: "/panel" });
    expect(rutaPanel("CLIENTE", [])[0]!.texto).toBe("Panel");
  });
});

describe("NavegacionRuta · botón de regreso y migas", () => {
  const ruta = rutaPanel("COMERCIANTE", [{ texto: "Productos", href: "/panel/productos", volver: "Mis productos" }, { texto: "Editar producto" }]);

  it("el botón lleva al tramo anterior por una ruta explícita (no router.back) y su nombre accesible es «Volver a …»", () => {
    render(<NavegacionRuta ruta={ruta} />);
    const volver = screen.getByRole("link", { name: "Volver a Mis productos" });
    expect(volver).toHaveAttribute("href", "/panel/productos");
  });

  it("las migas son enlaces funcionales salvo la última, que marca la página actual", () => {
    render(<NavegacionRuta ruta={ruta} />);
    const migas = screen.getByRole("navigation", { name: "Ruta de navegación" });
    expect(within(migas).getByRole("link", { name: "Mi puesto" })).toHaveAttribute("href", "/panel");
    expect(within(migas).getByRole("link", { name: "Productos" })).toHaveAttribute("href", "/panel/productos");
    const actual = within(migas).getByText("Editar producto");
    expect(actual).toHaveAttribute("aria-current", "page");
    expect(actual.closest("a")).toBeNull();
  });

  it("con dos tramos el regreso va a la raíz del panel", () => {
    render(<NavegacionRuta ruta={rutaPanel("COMERCIANTE", [{ texto: "Pedidos" }])} />);
    expect(screen.getByRole("link", { name: "Volver a Mi puesto" })).toHaveAttribute("href", "/panel");
  });

  it("no muestra nada sin ruta, con un solo tramo o si el tramo anterior no tiene enlace", () => {
    const { container, rerender } = render(<NavegacionRuta />);
    expect(container).toBeEmptyDOMElement();
    rerender(<NavegacionRuta ruta={[{ texto: "Panel", href: "/panel" }]} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<NavegacionRuta ruta={[{ texto: "Sin enlace" }, { texto: "Actual" }]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
