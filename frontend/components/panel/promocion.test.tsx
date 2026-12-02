import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Producto, Promocion } from "@/lib/tipos";

const m = vi.hoisted(() => ({ obtenerPromocion: vi.fn(), guardarPromocion: vi.fn(), quitarPromocion: vi.fn(), listarProductos: vi.fn() }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), ...m }));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("next/image", () => ({ default: (p: { alt: string }) => <span role="img" aria-label={p.alt} /> }));

import { OfertaRapida } from "@/components/panel/OfertaRapida";
import { PromocionProducto } from "@/components/panel/PromocionProducto";
import { etiquetaOferta, textoOferta } from "@/lib/ofertas";

const PUESTO = "pu1";
const prod = (id: string, nombre: string, precio: string, unidadVenta = "KILOGRAMO"): Producto => ({
  id, puestoId: PUESTO, categoriaId: "c", nombre, descripcion: null, precio, unidadVenta, presentacion: null, estado: "PUBLICADO", imagenes: [], creadoEn: "",
});
const PALTA = prod("palta", "Palta fuerte", "8.50");
const MANGO = prod("mango", "Mango Kent", "6.00");
const HUEVOS = prod("huevos", "Huevos", "0.50", "UNIDAD");
const promo = (p: Partial<Promocion>): Promocion => ({
  id: "x", productoId: "palta", productoNombre: "Palta fuerte", tipo: "PRECIO_OFERTA", precioOferta: "6.90", compraMinima: null, productoBeneficio: null, cantidadRegalo: null,
  porcentajeDescuento: null, vigenteHasta: null, activa: true, vigente: true, actualizadoEn: "", ...p,
});

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  m.obtenerPromocion.mockResolvedValue(null);
  m.listarProductos.mockResolvedValue({ datos: [PALTA, MANGO, HUEVOS], pagina: 1, limite: 100, total: 3, totalPaginas: 1 });
});

describe("OfertaRapida · «Poner en oferta» desde la lista de productos", () => {
  it("un clic abre el campo, escribe el precio y sube: PRECIO_OFERTA con el importe exacto", async () => {
    m.guardarPromocion.mockResolvedValue(promo({}));
    const alCambiar = vi.fn();
    render(<OfertaRapida producto={PALTA} promocion={null} alCambiar={alCambiar} />);
    await userEvent.click(screen.getByRole("button", { name: "Poner en oferta" }));
    await userEvent.type(screen.getByLabelText("Precio de oferta (S/)"), "6,9");
    await userEvent.click(screen.getByRole("button", { name: "Poner oferta" }));
    expect(m.guardarPromocion).toHaveBeenCalledWith("palta", { tipo: "PRECIO_OFERTA", precioOferta: "6.90" });
    await waitFor(() => expect(alCambiar).toHaveBeenCalled());
  });

  it("no envía un precio que no rebaja, ni cero, ni texto, y lo explica", async () => {
    render(<OfertaRapida producto={PALTA} promocion={null} alCambiar={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Poner en oferta" }));
    for (const malo of ["8.50", "9", "0", "abc", "6.999"]) {
      const campo = screen.getByLabelText("Precio de oferta (S/)");
      await userEvent.clear(campo);
      await userEvent.type(campo, malo);
      await userEvent.click(screen.getByRole("button", { name: "Poner oferta" }));
      expect(await screen.findByRole("alert"), malo).toBeInTheDocument();
    }
    expect(m.guardarPromocion).not.toHaveBeenCalled();
  });

  it("con oferta puesta muestra el resumen y permite quitarla", async () => {
    m.quitarPromocion.mockResolvedValue({ productoId: "palta", promocion: null });
    const alCambiar = vi.fn();
    render(<OfertaRapida producto={PALTA} promocion={promo({})} alCambiar={alCambiar} />);
    expect(screen.getByTestId("oferta-rapida")).toHaveTextContent("Oferta: S/ 6.90");
    await userEvent.click(screen.getByRole("button", { name: "Quitar oferta" }));
    expect(m.quitarPromocion).toHaveBeenCalledWith("palta");
    await waitFor(() => expect(alCambiar).toHaveBeenCalled());
  });

  it("ofrece ir a la página del producto para un regalo o un descuento en otro producto", async () => {
    render(<OfertaRapida producto={PALTA} promocion={null} alCambiar={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Poner en oferta" }));
    expect(screen.getByRole("link", { name: /Regalo o descuento/ })).toHaveAttribute("href", "/panel/productos/palta#oferta");
  });
});

describe("PromocionProducto · página del producto", () => {
  it("precio de oferta: muestra «así lo verá el cliente» con el precio tachado y guarda", async () => {
    m.guardarPromocion.mockResolvedValue(promo({}));
    render(<PromocionProducto producto={PALTA} soloLectura={false} />);
    await userEvent.click(await screen.findByRole("button", { name: "Poner en oferta" }));
    await userEvent.type(screen.getByLabelText("Precio de oferta (S/)"), "6.90");
    const vista = await screen.findByTestId("vista-oferta");
    expect(vista.querySelector("[data-precio-original]")).toHaveTextContent("S/ 8.50 / kg");
    expect(vista.querySelector("[data-precio-oferta]")).toHaveTextContent("S/ 6.90");
    await userEvent.click(screen.getByRole("button", { name: "Guardar oferta" }));
    expect(m.guardarPromocion).toHaveBeenCalledWith("palta", { tipo: "PRECIO_OFERTA", precioOferta: "6.90" });
    expect(await screen.findByText(/Oferta guardada/)).toBeInTheDocument();
    expect(screen.getByTestId("oferta-actual")).toBeInTheDocument();
  });

  it("regalo por compra: lleva 2 kg, el mismo producto (o uno propio) gratis; envía cantidades exactas", async () => {
    m.guardarPromocion.mockResolvedValue(promo({ tipo: "REGALO", precioOferta: null, compraMinima: 2, cantidadRegalo: 0.5, productoBeneficio: { id: "mango", nombre: "Mango Kent", unidadVenta: "KILOGRAMO" } }));
    render(<PromocionProducto producto={PALTA} soloLectura={false} />);
    await userEvent.click(await screen.findByRole("button", { name: "Poner en oferta" }));
    await userEvent.click(screen.getByRole("radio", { name: /Regalo por su compra/ }));
    await userEvent.type(screen.getByLabelText(/^Si el cliente lleva \(/), "2");
    await userEvent.selectOptions(screen.getByLabelText("Se lleva gratis"), "mango");
    const cantidad = screen.getByLabelText(/Cantidad de regalo/);
    await userEvent.clear(cantidad);
    await userEvent.type(cantidad, "0,5");
    expect(await screen.findByTestId("vista-oferta")).toHaveTextContent("Lleva 2 kg y llévate 0.5 kg de Mango Kent gratis");
    await userEvent.click(screen.getByRole("button", { name: "Guardar oferta" }));
    expect(m.guardarPromocion).toHaveBeenCalledWith("palta", { tipo: "REGALO", compraMinima: 2, productoBeneficioId: "mango", cantidadRegalo: 0.5 });
  });

  it("por defecto el regalo es el mismo producto (lleva 2, el tercero gratis)", async () => {
    m.guardarPromocion.mockResolvedValue(promo({ tipo: "REGALO" }));
    render(<PromocionProducto producto={PALTA} soloLectura={false} />);
    await userEvent.click(await screen.findByRole("button", { name: "Poner en oferta" }));
    await userEvent.click(screen.getByRole("radio", { name: /Regalo por su compra/ }));
    await userEvent.type(screen.getByLabelText(/^Si el cliente lleva \(/), "2");
    await userEvent.click(screen.getByRole("button", { name: "Guardar oferta" }));
    expect(m.guardarPromocion).toHaveBeenCalledWith("palta", { tipo: "REGALO", compraMinima: 2, productoBeneficioId: "palta", cantidadRegalo: 1 });
  });

  it("descuento en otro producto: porcentaje entero de 1 a 90 sobre otro producto del puesto", async () => {
    m.guardarPromocion.mockResolvedValue(promo({ tipo: "DESCUENTO_OTRO" }));
    render(<PromocionProducto producto={PALTA} soloLectura={false} />);
    await userEvent.click(await screen.findByRole("button", { name: "Poner en oferta" }));
    await userEvent.click(screen.getByRole("radio", { name: /Descuento en otro producto/ }));
    expect(screen.queryByRole("option", { name: "Palta fuerte" })).toBeNull(); // no puede ser el mismo
    await userEvent.type(screen.getByLabelText(/^Si el cliente lleva \(/), "3");
    await userEvent.click(screen.getByRole("button", { name: "Guardar oferta" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Elija el producto que llevará el descuento/);
    await userEvent.selectOptions(screen.getByLabelText("Tiene descuento este producto"), "mango");
    const pct = screen.getByLabelText("Descuento (%)");
    await userEvent.clear(pct);
    await userEvent.type(pct, "95");
    await userEvent.click(screen.getByRole("button", { name: "Guardar oferta" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/entre 1 y 90/);
    await userEvent.clear(pct);
    await userEvent.type(pct, "20");
    await userEvent.click(screen.getByRole("button", { name: "Guardar oferta" }));
    expect(m.guardarPromocion).toHaveBeenCalledWith("palta", { tipo: "DESCUENTO_OTRO", compraMinima: 3, productoBeneficioId: "mango", porcentajeDescuento: 20 });
  });

  it("por unidades enteras no admite fracciones en la compra mínima ni en el regalo", async () => {
    render(<PromocionProducto producto={HUEVOS} soloLectura={false} />);
    await userEvent.click(await screen.findByRole("button", { name: "Poner en oferta" }));
    await userEvent.click(screen.getByRole("radio", { name: /Regalo por su compra/ }));
    await userEvent.type(screen.getByLabelText(/^Si el cliente lleva \(/), "1.5");
    await userEvent.click(screen.getByRole("button", { name: "Guardar oferta" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/no admite decimales/);
    expect(m.guardarPromocion).not.toHaveBeenCalled();
  });

  it("con oferta guardada: se ve cómo la ve el cliente, se puede cambiar y quitar; el administrador solo la ve", async () => {
    m.obtenerPromocion.mockResolvedValue(promo({}));
    m.quitarPromocion.mockResolvedValue({ productoId: "palta", promocion: null });
    const { unmount } = render(<PromocionProducto producto={PALTA} soloLectura={false} />);
    const actual = await screen.findByTestId("oferta-actual");
    expect(actual.querySelector("[data-precio-oferta]")).toHaveTextContent("S/ 6.90");
    await userEvent.click(screen.getByRole("button", { name: "Quitar oferta" }));
    expect(m.quitarPromocion).toHaveBeenCalledWith("palta");
    expect(await screen.findByText(/Oferta quitada/)).toBeInTheDocument();
    unmount();
    render(<PromocionProducto producto={PALTA} soloLectura />);
    await screen.findByTestId("oferta-actual");
    expect(screen.queryByRole("button", { name: /Quitar|Cambiar|Poner/ })).toBeNull();
  });

  it("una oferta vencida se indica como tal", async () => {
    m.obtenerPromocion.mockResolvedValue(promo({ vigente: false, vigenteHasta: "2026-11-01T00:00:00Z" }));
    render(<PromocionProducto producto={PALTA} soloLectura={false} />);
    expect(await screen.findByText(/Oferta vencida/)).toBeInTheDocument();
  });
});

describe("textos de oferta", () => {
  it("etiquetas y frases para el cliente", () => {
    expect(etiquetaOferta({ tipo: "PRECIO_OFERTA", precioOferta: "6.90", porcentajeAhorro: 19, vigenteHasta: null })).toBe("-19 %");
    expect(etiquetaOferta({ tipo: "REGALO", vigenteHasta: null })).toBe("Regalo");
    expect(textoOferta({ tipo: "DESCUENTO_OTRO", compraMinima: 3, porcentajeDescuento: 20, beneficio: { productoId: "m", nombre: "Mango Kent", unidadVenta: "KILOGRAMO" }, vigenteHasta: null }, "KILOGRAMO")).toBe("Lleva 3 kg y Mango Kent tiene 20 % de descuento");
    expect(textoOferta({ tipo: "REGALO", compraMinima: 12, cantidadRegalo: 1, beneficio: { productoId: "m", nombre: "Huevos", unidadVenta: "DOCENA" }, vigenteHasta: null }, "UNIDAD")).toBe("Lleva 12 unidades y llévate 1 docena de Huevos gratis");
  });
});
