import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { FormularioProducto } from "@/components/panel/FormularioProducto";
import type { Categoria, Producto, Puesto } from "@/lib/tipos";

vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));

const PUESTO: Puesto = { id: "pu1", codigo: "B-12", nombre: "Frutas y Verduras El Valle" } as Puesto;
const cat = (id: string, nombre: string, slug: string): Categoria => ({ id, nombre, slug, descripcion: null, activa: true });
const CATEGORIAS = [cat("c-frutas", "Frutas", "frutas"), cat("c-verd", "Verduras", "verduras"), cat("c-abarr", "Abarrotes", "abarrotes")];
const existente = (p: Partial<Producto> = {}): Producto => ({
  id: "p1", puestoId: "pu1", categoriaId: "c-frutas", nombre: "Palta fuerte", descripcion: null, precio: "8.50", unidadVenta: "KILOGRAMO", presentacion: null,
  estado: "BORRADOR", imagenes: [], creadoEn: "", ...p,
});

const montar = (props: Partial<React.ComponentProps<typeof FormularioProducto>> = {}) => {
  const alGuardar = vi.fn().mockResolvedValue(undefined);
  render(<FormularioProducto puestos={[PUESTO]} categorias={CATEGORIAS} etiquetaBoton="Guardar y continuar" alGuardar={alGuardar} {...props} />);
  return alGuardar;
};

describe("FormularioProducto · unidad por producto", () => {
  it("la categoría sugiere una unidad y se puede cambiar; el producto la configura individualmente", async () => {
    const alGuardar = montar();
    await userEvent.selectOptions(screen.getByLabelText("Categoría"), "c-frutas");
    expect(screen.getByLabelText("Unidad de venta")).toHaveValue("KILOGRAMO");
    expect(screen.getByText(/Sugerida según/)).toBeInTheDocument();
    expect(screen.getByLabelText("Precio por kg (S/)")).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Unidad de venta"), "PAQUETE"); // elección propia: deja de sugerirse
    await userEvent.selectOptions(screen.getByLabelText("Categoría"), "c-verd");
    expect(screen.getByLabelText("Unidad de venta")).toHaveValue("PAQUETE");
    await userEvent.type(screen.getByLabelText("Nombre del producto"), "Tomate");
    await userEvent.type(screen.getByLabelText(/Precio por/), "3.50");
    await userEvent.click(screen.getByRole("button", { name: "Guardar y continuar" }));
    await waitFor(() => expect(alGuardar).toHaveBeenCalledWith(expect.objectContaining({ unidadVenta: "PAQUETE", categoriaId: "c-verd", nombre: "Tomate", precio: "3.50", puestoId: "pu1" })));
  });

  it("el nombre afina la sugerencia: Culantro → manojo; Lechuga → unidad", async () => {
    montar();
    await userEvent.selectOptions(screen.getByLabelText("Categoría"), "c-verd");
    expect(screen.getByLabelText("Unidad de venta")).toHaveValue("KILOGRAMO");
    await userEvent.type(screen.getByLabelText("Nombre del producto"), "Culantro");
    await userEvent.tab();
    expect(screen.getByLabelText("Unidad de venta")).toHaveValue("MANOJO");
    expect(screen.getByText(/unidades completas: no admite decimales/)).toBeInTheDocument();
  });

  it("la unidad se explica: kg admite decimales; unidad, no", async () => {
    montar();
    await userEvent.selectOptions(screen.getByLabelText("Unidad de venta"), "KILOGRAMO");
    expect(screen.getByText(/admite decimales \(0\.25, 1\.5, 10\.5\)/)).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Unidad de venta"), "UNIDAD");
    expect(screen.getByText(/no admite decimales/)).toBeInTheDocument();
  });

  it("con existencias, la unidad queda bloqueada y se explica por qué", () => {
    montar({ inicial: existente(), unidadBloqueada: "No se puede cambiar: ya tiene 40 kg en el puesto." });
    expect(screen.getByLabelText("Unidad de venta")).toBeDisabled();
    expect(screen.getByText(/ya tiene 40 kg en el puesto/)).toBeInTheDocument();
  });
});

describe("FormularioProducto · no duplica productos", () => {
  async function llenar() {
    await userEvent.selectOptions(screen.getByLabelText("Categoría"), "c-frutas");
    await userEvent.type(screen.getByLabelText("Nombre del producto"), "  palta  FUERTE ");
    await userEvent.type(screen.getByLabelText(/Precio por/), "8.50");
  }

  it("avisa si ya existe un producto con ese nombre en el puesto y ofrece abrirlo; no lo crea hasta confirmar", async () => {
    const alGuardar = montar({ existentes: [existente()] });
    await llenar();
    await userEvent.click(screen.getByRole("button", { name: "Guardar y continuar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Ya tiene un producto llamado Palta fuerte/);
    expect(screen.getByRole("link", { name: "Abrir el producto existente" })).toHaveAttribute("href", "/panel/productos/p1");
    expect(alGuardar).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Crear otro de todos modos" }));
    await userEvent.click(screen.getByRole("button", { name: "Guardar y continuar" }));
    await waitFor(() => expect(alGuardar).toHaveBeenCalledTimes(1));
  });

  it("un nombre igual en OTRO puesto no es duplicado", async () => {
    const alGuardar = montar({ existentes: [existente({ puestoId: "otro" })] });
    await llenar();
    await userEvent.click(screen.getByRole("button", { name: "Guardar y continuar" }));
    await waitFor(() => expect(alGuardar).toHaveBeenCalledTimes(1));
  });

  it("un doble clic al guardar crea un solo producto", async () => {
    let resolver!: () => void;
    const alGuardar = vi.fn(() => new Promise<void>((r) => (resolver = r)));
    montar({ alGuardar });
    await llenar();
    const boton = screen.getByRole("button", { name: "Guardar y continuar" });
    await userEvent.dblClick(boton);
    expect(alGuardar).toHaveBeenCalledTimes(1);
    resolver();
  });
});
