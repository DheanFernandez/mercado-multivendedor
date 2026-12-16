import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ExistenciasProducto, Producto } from "@/lib/tipos";

const m = vi.hoisted(() => ({
  consultarInventario: vi.fn(),
  listarMovimientos: vi.fn(),
  registrarMovimiento: vi.fn(),
  subirImagen: vi.fn(),
  eliminarImagen: vi.fn(),
  prepararImagen: vi.fn(),
}));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), ...m }));
vi.mock("@/lib/optimizarImagen", () => ({ MAX_ENTRADA: 15 * 1024 * 1024, MAX_SUBIDA: 2 * 1024 * 1024, prepararImagen: (f: File) => m.prepararImagen(f) }));
vi.mock("next/image", () => ({ default: (p: { alt: string }) => <span role="img" aria-label={p.alt} /> }));

import { GestorImagenes } from "@/components/panel/GestorImagenes";
import { InventarioProducto } from "@/components/panel/InventarioProducto";
import { PublicacionProducto } from "@/components/panel/PublicacionProducto";

const ID = "00000000-0000-4000-8000-0000000005a1";
const PUESTO = "00000000-0000-4000-8000-000000000b12";
const existencias = (p: Partial<ExistenciasProducto> = {}): ExistenciasProducto => ({
  productoId: ID, puestoId: PUESTO, unidadVenta: "KILOGRAMO", stockFisico: 40, stockReservado: 4.5, stockDisponible: 35.5, ...p,
});
const vacio = { datos: [], pagina: 1, limite: 10, total: 0, totalPaginas: 0 };

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  m.listarMovimientos.mockResolvedValue(vacio);
  m.prepararImagen.mockImplementation(async (f: File) => f);
});

const abrirMasOpciones = () => userEvent.click(screen.getByText(/Más opciones/));

describe("InventarioProducto · con la unidad real del producto", () => {
  it("Palta fuerte: muestra Disponible 35.5 kg, En el puesto 40 kg y Reservado 4.5 kg", async () => {
    m.consultarInventario.mockResolvedValue(existencias());
    render(<InventarioProducto productoId={ID} soloLectura={false} />);
    expect(await screen.findByText("35.5 kg")).toBeInTheDocument();
    expect(screen.getByText("40 kg")).toBeInTheDocument();
    expect(screen.getByText("4.5 kg")).toBeInTheDocument();
  });

  it("Culantro: Disponible 20 manojos, En el puesto 25 manojos, Reservado 5 manojos, y el campo dice «Cantidad en manojos»", async () => {
    m.consultarInventario.mockResolvedValue(existencias({ unidadVenta: "MANOJO", stockFisico: 25, stockReservado: 5, stockDisponible: 20 }));
    render(<InventarioProducto productoId={ID} soloLectura={false} />);
    expect(await screen.findByText("20 manojos")).toBeInTheDocument();
    expect(screen.getByText("25 manojos")).toBeInTheDocument();
    expect(screen.getByText("5 manojos")).toBeInTheDocument();
    expect(screen.getByLabelText("Cantidad en manojos")).toBeInTheDocument();
  });

  it("agregar mercadería es lo primero que se ve: 10.5 kg (con coma) se envía como INGRESO y se muestra la vista previa", async () => {
    m.consultarInventario.mockResolvedValue(existencias());
    m.registrarMovimiento.mockResolvedValue(existencias({ stockFisico: 50.5, stockDisponible: 46 }));
    render(<InventarioProducto productoId={ID} soloLectura={false} />);
    await screen.findByText("35.5 kg");
    expect(screen.getByRole("heading", { name: "Agregar mercadería" })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Cantidad en kg"), "10,5");
    await abrirMasOpciones();
    await userEvent.type(screen.getByLabelText(/Motivo/), "Compra al proveedor");
    expect(screen.getByTestId("vista-previa")).toHaveTextContent("Quedarán disponibles: 46 kg");
    await userEvent.click(screen.getByRole("button", { name: "Agregar al inventario" }));
    expect(m.registrarMovimiento).toHaveBeenCalledWith(ID, { tipo: "INGRESO", cantidad: 10.5, motivo: "Compra al proveedor" });
    expect(await screen.findByText(/Disponible ahora: 46 kg/)).toBeInTheDocument();
  });

  it("devolución y corrección están en «Más opciones»; la corrección resta con motivo obligatorio", async () => {
    m.consultarInventario.mockResolvedValue(existencias());
    m.registrarMovimiento.mockResolvedValue(existencias({ stockFisico: 38, stockDisponible: 33.5 }));
    render(<InventarioProducto productoId={ID} soloLectura={false} />);
    await screen.findByText("35.5 kg");
    await abrirMasOpciones();
    await userEvent.selectOptions(screen.getByLabelText("Tipo de movimiento"), "AJUSTE");
    await userEvent.type(screen.getByLabelText("Cantidad en kg"), "2");
    await userEvent.click(screen.getByRole("button", { name: "Registrar corrección" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("requiere indicar el motivo");
    expect(m.registrarMovimiento).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText(/Motivo/), "Merma");
    await userEvent.click(screen.getByRole("button", { name: "Registrar corrección" }));
    expect(m.registrarMovimiento).toHaveBeenCalledWith(ID, { tipo: "AJUSTE", cantidad: -2, motivo: "Merma" });
  });

  it("por manojo no admite fracciones y por kg no admite más de 3 decimales: no se envía nada", async () => {
    m.consultarInventario.mockResolvedValue(existencias({ unidadVenta: "MANOJO", stockFisico: 25, stockReservado: 5, stockDisponible: 20 }));
    const { unmount } = render(<InventarioProducto productoId={ID} soloLectura={false} />);
    await screen.findByText("20 manojos");
    await userEvent.type(screen.getByLabelText("Cantidad en manojos"), "1.5");
    await userEvent.click(screen.getByRole("button", { name: "Agregar al inventario" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/no admite decimales/);
    unmount();
    m.consultarInventario.mockResolvedValue(existencias());
    render(<InventarioProducto productoId={ID} soloLectura={false} />);
    await screen.findByText("35.5 kg");
    await userEvent.type(screen.getByLabelText("Cantidad en kg"), "1.2345");
    await userEvent.click(screen.getByRole("button", { name: "Agregar al inventario" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/3 decimales/);
    expect(m.registrarMovimiento).not.toHaveBeenCalled();
  });

  it("el historial conserva movimientos y motivos con su unidad", async () => {
    m.consultarInventario.mockResolvedValue(existencias());
    m.listarMovimientos.mockResolvedValue({
      ...vacio,
      total: 2,
      datos: [
        { id: "1", tipo: "INGRESO", variacionFisica: 10.5, variacionReservada: 0, stockFisicoDespues: 40, stockReservadoDespues: 4.5, motivo: "Compra al proveedor", actorId: null, referencia: null, creadoEn: "2026-12-02T10:24:00Z" },
        { id: "2", tipo: "RESERVA", variacionFisica: 0, variacionReservada: 4.5, stockFisicoDespues: 29.5, stockReservadoDespues: 4.5, motivo: null, actorId: null, referencia: "p", creadoEn: "2026-12-02T09:00:00Z" },
      ],
    });
    render(<InventarioProducto productoId={ID} soloLectura={false} />);
    const lista = within(await screen.findByRole("list"));
    expect(lista.getByText("+10.5 kg")).toBeInTheDocument();
    expect(lista.getByText("Compra al proveedor")).toBeInTheDocument();
    expect(lista.getByText("Reservado para un pedido")).toBeInTheDocument();
    expect(lista.getByText("+4.5 kg")).toBeInTheDocument();
  });

  it("el administrador solo consulta: sin formulario", async () => {
    m.consultarInventario.mockResolvedValue(existencias());
    render(<InventarioProducto productoId={ID} soloLectura />);
    await screen.findByText("35.5 kg");
    expect(screen.queryByRole("button", { name: /Agregar al inventario|Registrar/ })).toBeNull();
  });

  it("avisa a la página las existencias para que pueda mostrar «Agotado»", async () => {
    m.consultarInventario.mockResolvedValue(existencias({ stockFisico: 0, stockReservado: 0, stockDisponible: 0 }));
    const alCambiar = vi.fn();
    render(<InventarioProducto productoId={ID} soloLectura={false} alCambiarExistencias={alCambiar} />);
    await waitFor(() => expect(alCambiar).toHaveBeenCalledWith(expect.objectContaining({ stockDisponible: 0 })));
  });
});

describe("InventarioProducto · entrada en cajas, sacos, cientos, kg y unidades", () => {
  const porUnidad = (p: Partial<ExistenciasProducto> = {}) => existencias({ unidadVenta: "UNIDAD", stockFisico: 100, stockReservado: 0, stockDisponible: 100, ...p });

  it("ofrece las formas de contar según el producto: por unidad (unidades, cientos, cajas, sacos), por kg (kg, cajas, sacos)", async () => {
    m.consultarInventario.mockResolvedValue(porUnidad());
    const { unmount } = render(<InventarioProducto productoId={ID} soloLectura={false} />);
    await screen.findAllByText("100 unidades");
    expect(screen.getAllByRole("radio", { name: /^(Unidades|Cientos|Cajas|Sacos)$/ })).toHaveLength(4);
    unmount();
    m.consultarInventario.mockResolvedValue(existencias());
    render(<InventarioProducto productoId={ID} soloLectura={false} />);
    await screen.findByText("35.5 kg");
    expect(screen.getAllByRole("radio", { name: /^(Kg|Cientos|Cajas|Sacos)$/ }).map((r) => (r as HTMLInputElement).value)).toEqual(["BASE", "CAJA", "SACO"]);
  });

  it("3 cajas de 50 unidades suman 150: muestra la cuenta, el resultado y lo guarda en el historial", async () => {
    m.consultarInventario.mockResolvedValue(porUnidad());
    m.registrarMovimiento.mockResolvedValue(porUnidad({ stockFisico: 250, stockDisponible: 250 }));
    render(<InventarioProducto productoId={ID} soloLectura={false} />);
    await screen.findAllByText("100 unidades");
    await userEvent.click(screen.getByRole("radio", { name: "Cajas" }));
    await userEvent.type(screen.getByLabelText("Cantidad en cajas"), "3");
    expect(screen.getByRole("status")).toHaveTextContent(/Escriba cuántas unidades trae cada caja/);
    await userEvent.type(screen.getByLabelText("Cada caja trae (unidades)"), "50");
    expect(screen.getByTestId("vista-previa")).toHaveTextContent("Se sumarán 150 unidades (3 cajas × 50 unidades)");
    expect(screen.getByTestId("vista-previa")).toHaveTextContent("Quedarán disponibles: 250 unidades");
    await userEvent.click(screen.getByRole("button", { name: "Agregar al inventario" }));
    expect(m.registrarMovimiento).toHaveBeenCalledWith(ID, { tipo: "INGRESO", cantidad: 150, motivo: "3 cajas × 50 unidades" });
  });

  it("2 sacos de 25 kg suman 50 kg", async () => {
    m.consultarInventario.mockResolvedValue(existencias());
    m.registrarMovimiento.mockResolvedValue(existencias({ stockFisico: 90, stockDisponible: 85.5 }));
    render(<InventarioProducto productoId={ID} soloLectura={false} />);
    await screen.findByText("35.5 kg");
    await userEvent.click(screen.getByRole("radio", { name: "Sacos" }));
    await userEvent.type(screen.getByLabelText("Cantidad en sacos"), "2");
    await userEvent.type(screen.getByLabelText("Cada saco trae (kg)"), "25");
    await userEvent.click(screen.getByRole("button", { name: "Agregar al inventario" }));
    expect(m.registrarMovimiento).toHaveBeenCalledWith(ID, { tipo: "INGRESO", cantidad: 50, motivo: "2 sacos × 25 kg" });
  });

  it("2 cientos son 200 unidades", async () => {
    m.consultarInventario.mockResolvedValue(porUnidad());
    m.registrarMovimiento.mockResolvedValue(porUnidad({ stockFisico: 300, stockDisponible: 300 }));
    render(<InventarioProducto productoId={ID} soloLectura={false} />);
    await screen.findAllByText("100 unidades");
    await userEvent.click(screen.getByRole("radio", { name: "Cientos" }));
    await userEvent.type(screen.getByLabelText("Cantidad en cientos"), "2");
    expect(screen.getByTestId("vista-previa")).toHaveTextContent("Se sumarán 200 unidades (2 cientos)");
    await userEvent.click(screen.getByRole("button", { name: "Agregar al inventario" }));
    expect(m.registrarMovimiento).toHaveBeenCalledWith(ID, { tipo: "INGRESO", cantidad: 200, motivo: "2 cientos" });
  });

  it("sin indicar lo que trae cada caja no se envía nada", async () => {
    m.consultarInventario.mockResolvedValue(porUnidad());
    render(<InventarioProducto productoId={ID} soloLectura={false} />);
    await screen.findAllByText("100 unidades");
    await userEvent.click(screen.getByRole("radio", { name: "Cajas" }));
    await userEvent.type(screen.getByLabelText("Cantidad en cajas"), "3");
    await userEvent.click(screen.getByRole("button", { name: "Agregar al inventario" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Escriba cuántas unidades trae cada caja/);
    expect(m.registrarMovimiento).not.toHaveBeenCalled();
  });

  it("una nota escrita por la persona tiene prioridad sobre la cuenta automática", async () => {
    m.consultarInventario.mockResolvedValue(porUnidad());
    m.registrarMovimiento.mockResolvedValue(porUnidad({ stockFisico: 120, stockDisponible: 120 }));
    render(<InventarioProducto productoId={ID} soloLectura={false} />);
    await screen.findAllByText("100 unidades");
    await userEvent.click(screen.getByRole("radio", { name: "Cajas" }));
    await userEvent.type(screen.getByLabelText("Cantidad en cajas"), "2");
    await userEvent.type(screen.getByLabelText("Cada caja trae (unidades)"), "10");
    await abrirMasOpciones();
    await userEvent.type(screen.getByLabelText(/Motivo/), "Pedido a Don Luis");
    await userEvent.click(screen.getByRole("button", { name: "Agregar al inventario" }));
    expect(m.registrarMovimiento).toHaveBeenCalledWith(ID, { tipo: "INGRESO", cantidad: 20, motivo: "Pedido a Don Luis" });
  });
});

const producto = (p: Partial<Producto> = {}): Producto => ({
  id: ID, puestoId: PUESTO, categoriaId: "c", nombre: "Palta fuerte", descripcion: null, precio: "8.50", unidadVenta: "KILOGRAMO", presentacion: null,
  estado: "BORRADOR", imagenes: [], creadoEn: "2026-12-02T00:00:00Z", ...p,
});

describe("PublicacionProducto · borrador, publicado, oculto y agotado", () => {
  const montar = (p: Producto, disponible: number | null, extra: Partial<React.ComponentProps<typeof PublicacionProducto>> = {}) => {
    const alCambiar = vi.fn();
    const alAgregarExistencias = vi.fn();
    render(<PublicacionProducto producto={p} disponible={disponible} soloLectura={false} ocupado={false} alCambiar={alCambiar} alAgregarExistencias={alAgregarExistencias} {...extra} />);
    return { alCambiar, alAgregarExistencias };
  };

  it("borrador: «Publicar producto» y aviso de que sin fotografía ni existencias se mostrará Agotado", async () => {
    const { alCambiar } = montar(producto(), 0);
    expect(document.querySelector('[data-situacion="BORRADOR"]')).not.toBeNull();
    expect(screen.getByText(/Todavía no tiene fotografía ni existencias/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Publicar producto" }));
    expect(alCambiar).toHaveBeenCalledWith("PUBLICAR");
    expect(screen.queryByRole("button", { name: "Ocultar del catálogo" })).toBeNull();
  });

  it("publicado con existencias: «Ocultar del catálogo», sin «Agregar existencias»", async () => {
    const { alCambiar } = montar(producto({ estado: "PUBLICADO" }), 35.5);
    expect(document.querySelector('[data-situacion="PUBLICADO"]')).not.toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Ocultar del catálogo" }));
    expect(alCambiar).toHaveBeenCalledWith("DESACTIVAR");
    expect(screen.queryByRole("button", { name: "Agregar existencias" })).toBeNull();
  });

  it("publicado sin existencias es «Agotado» (no «Oculto») y ofrece «Agregar existencias»", async () => {
    const { alAgregarExistencias } = montar(producto({ estado: "PUBLICADO" }), 0);
    expect(document.querySelector('[data-situacion="AGOTADO"]')).not.toBeNull();
    expect(screen.getByTestId("explicacion-situacion")).toHaveTextContent(/Agotado.*no se puede comprar/);
    await userEvent.click(screen.getByRole("button", { name: "Agregar existencias" }));
    expect(alAgregarExistencias).toHaveBeenCalled();
  });

  it("oculto: no se ve en el catálogo aunque tenga existencias, y se vuelve a publicar", async () => {
    const { alCambiar } = montar(producto({ estado: "DESACTIVADO" }), 20);
    expect(document.querySelector('[data-situacion="OCULTO"]')).not.toBeNull();
    expect(document.querySelector('[data-situacion="AGOTADO"]')).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Publicar producto" }));
    expect(alCambiar).toHaveBeenCalledWith("PUBLICAR");
  });

  it("el administrador no ve botones de acción", () => {
    montar(producto({ estado: "PUBLICADO" }), 5, { soloLectura: true });
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("GestorImagenes · subida libre, sin declaraciones", () => {
  const foto = (nombre = "palta.png", extra = "") => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47]), new TextEncoder().encode(extra)], nombre, { type: "image/png" });
  const entrada = (c: HTMLElement) => c.querySelector('input[type="file"]') as HTMLInputElement;

  it("no pide procedencia, casillas ni confirmaciones: solo «Agregar fotos»", () => {
    const { container } = render(<GestorImagenes producto={producto()} alCambiar={vi.fn()} />);
    expect(screen.getByText("Agregar fotos")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(entrada(container)).not.toBeDisabled();
    expect(entrada(container)).toHaveAttribute("accept", "image/*");
    expect(entrada(container)).toHaveAttribute("multiple");
  });

  it("una foto se sube sin declaración alguna", async () => {
    m.subirImagen.mockResolvedValue(producto());
    const alCambiar = vi.fn();
    const { container } = render(<GestorImagenes producto={producto()} alCambiar={alCambiar} />);
    await userEvent.upload(entrada(container), foto());
    await waitFor(() => expect(alCambiar).toHaveBeenCalled());
    expect(m.subirImagen).toHaveBeenCalledTimes(1);
    expect(m.subirImagen.mock.calls[0]![2]).toBeUndefined();
  });

  it("una imagen con marcas de IA también se sube: ya no se bloquea ni se exige declararla", async () => {
    m.subirImagen.mockResolvedValue(producto());
    const { container } = render(<GestorImagenes producto={producto()} alCambiar={vi.fn()} />);
    await userEvent.upload(entrada(container), foto("ia.png", "<Iptc4xmpExt:DigitalSourceType>trainedAlgorithmicMedia</Iptc4xmpExt:DigitalSourceType>"));
    await waitFor(() => expect(m.subirImagen).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("varias fotos se suben una tras otra", async () => {
    m.subirImagen.mockResolvedValue(producto());
    const { container } = render(<GestorImagenes producto={producto()} alCambiar={vi.fn()} />);
    await userEvent.upload(entrada(container), [foto("a.png"), foto("b.png"), foto("c.png")]);
    await waitFor(() => expect(m.subirImagen).toHaveBeenCalledTimes(3));
  });

  it("solo caben 5: sube las que entran y avisa de las demás", async () => {
    const cuatro = Array.from({ length: 4 }, (_, orden) => ({ id: `i${orden}`, url: null, textoAlternativo: null, orden, procedencia: null }));
    m.subirImagen.mockResolvedValue(producto());
    const { container } = render(<GestorImagenes producto={producto({ imagenes: cuatro })} alCambiar={vi.fn()} />);
    await userEvent.upload(entrada(container), [foto("a.png"), foto("b.png")]);
    await waitFor(() => expect(m.subirImagen).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Solo caben 5 fotos/);
  });

  it("si el navegador no puede leer el archivo, lo explica y no sube nada", async () => {
    m.prepararImagen.mockRejectedValue(new Error("Este navegador no puede leer ese archivo como imagen."));
    const { container } = render(<GestorImagenes producto={producto()} alCambiar={vi.fn()} />);
    await userEvent.upload(entrada(container), foto("rara.png"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/rara\.png: Este navegador no puede leer/);
    expect(m.subirImagen).not.toHaveBeenCalled();
  });

  it("la primera foto se marca como principal y cada una se puede quitar", async () => {
    const imagenes = [0, 1].map((orden) => ({ id: `i${orden}`, url: null, textoAlternativo: null, orden, procedencia: null }));
    m.eliminarImagen.mockResolvedValue(producto());
    render(<GestorImagenes producto={producto({ imagenes })} alCambiar={vi.fn()} />);
    expect(screen.getAllByText("Principal")).toHaveLength(1);
    await userEvent.click(screen.getAllByRole("button", { name: "Quitar" })[1]!);
    expect(m.eliminarImagen).toHaveBeenCalledWith(ID, "i1");
  });

  it("el administrador solo ve las fotos: sin botones ni zona de subida", () => {
    const imagenes = [{ id: "i0", url: null, textoAlternativo: null, orden: 0, procedencia: null }];
    const { container } = render(<GestorImagenes producto={producto({ imagenes })} soloLectura alCambiar={vi.fn()} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(entrada(container)).toBeNull();
  });
});
