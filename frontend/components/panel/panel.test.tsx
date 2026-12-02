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
}));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), ...m }));
vi.mock("@/lib/optimizarImagen", () => ({ MAX_ENTRADA: 15 * 1024 * 1024, MAX_SUBIDA: 2 * 1024 * 1024, optimizarImagen: async (f: File) => f }));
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
});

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

  it("«Agregar mercadería nueva» es la operación inicial: 10.5 kg (con coma) se envía como INGRESO y se muestra la vista previa", async () => {
    m.consultarInventario.mockResolvedValue(existencias());
    m.registrarMovimiento.mockResolvedValue(existencias({ stockFisico: 50.5, stockDisponible: 46 }));
    render(<InventarioProducto productoId={ID} soloLectura={false} />);
    await screen.findByText("35.5 kg");
    expect(screen.getByRole("option", { name: "Agregar mercadería nueva" })).toHaveProperty("selected", true);
    await userEvent.type(screen.getByLabelText("Cantidad en kg"), "10,5");
    await userEvent.type(screen.getByLabelText(/Motivo/), "Compra al proveedor");
    expect(screen.getByTestId("vista-previa")).toHaveTextContent("46 kg");
    await userEvent.click(screen.getByRole("button", { name: "Registrar ingreso" }));
    expect(m.registrarMovimiento).toHaveBeenCalledWith(ID, { tipo: "INGRESO", cantidad: 10.5, motivo: "Compra al proveedor" });
    expect(await screen.findByText(/Disponible ahora: 46 kg/)).toBeInTheDocument();
  });

  it("no obliga a usar «Devolución»: las otras operaciones son opcionales y la corrección resta con motivo obligatorio", async () => {
    m.consultarInventario.mockResolvedValue(existencias());
    m.registrarMovimiento.mockResolvedValue(existencias({ stockFisico: 38, stockDisponible: 33.5 }));
    render(<InventarioProducto productoId={ID} soloLectura={false} />);
    await screen.findByText("35.5 kg");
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
    await userEvent.click(screen.getByRole("button", { name: "Registrar ingreso" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/no admite decimales/);
    unmount();
    m.consultarInventario.mockResolvedValue(existencias());
    render(<InventarioProducto productoId={ID} soloLectura={false} />);
    await screen.findByText("35.5 kg");
    await userEvent.type(screen.getByLabelText("Cantidad en kg"), "1.2345");
    await userEvent.click(screen.getByRole("button", { name: "Registrar ingreso" }));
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
    expect(screen.queryByRole("button", { name: /Registrar/ })).toBeNull();
  });

  it("avisa a la página las existencias para que pueda mostrar «Agotado»", async () => {
    m.consultarInventario.mockResolvedValue(existencias({ stockFisico: 0, stockReservado: 0, stockDisponible: 0 }));
    const alCambiar = vi.fn();
    render(<InventarioProducto productoId={ID} soloLectura={false} alCambiarExistencias={alCambiar} />);
    await waitFor(() => expect(alCambiar).toHaveBeenCalledWith(expect.objectContaining({ stockDisponible: 0 })));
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

describe("GestorImagenes · una imagen de IA no puede registrarse como foto propia", () => {
  const png = (extra = "") => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47]), new TextEncoder().encode(extra)], "palta.png", { type: "image/png" });

  async function preparar(procedencia?: RegExp) {
    const alCambiar = vi.fn();
    const { container } = render(<GestorImagenes producto={producto()} alCambiar={alCambiar} />);
    if (procedencia) await userEvent.click(screen.getByRole("radio", { name: procedencia }));
    await userEvent.click(screen.getByRole("checkbox"));
    return { alCambiar, entrada: container.querySelector('input[type="file"]') as HTMLInputElement };
  }

  it("ofrece la opción «imagen ilustrativa o creada con IA»", () => {
    render(<GestorImagenes producto={producto()} alCambiar={vi.fn()} />);
    expect(screen.getByRole("radio", { name: /ilustración o una imagen creada con inteligencia artificial/ })).toBeInTheDocument();
  });

  it("si el archivo trae marcas de IA y se declaró como propia: no se sube, se marca «ilustrativa» y se explica", async () => {
    const { alCambiar, entrada } = await preparar();
    await userEvent.upload(entrada, png("<Iptc4xmpExt:DigitalSourceType>trainedAlgorithmicMedia</Iptc4xmpExt:DigitalSourceType>"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/creada con inteligencia artificial/);
    expect(m.subirImagen).not.toHaveBeenCalled();
    expect(alCambiar).not.toHaveBeenCalled();
    expect(screen.getByRole("radio", { name: /ilustración o una imagen creada/ })).toBeChecked();
  });

  it("una imagen declarada como ilustrativa sí se sube, con procedencia ILUSTRATIVA", async () => {
    m.subirImagen.mockResolvedValue(producto({ imagenes: [{ id: "i", url: "http://x/a.webp", textoAlternativo: null, orden: 0, procedencia: "ILUSTRATIVA" }] }));
    const { alCambiar, entrada } = await preparar(/ilustración o una imagen creada/);
    await userEvent.upload(entrada, png("<Iptc4xmpExt:DigitalSourceType>trainedAlgorithmicMedia</Iptc4xmpExt:DigitalSourceType>"));
    await waitFor(() => expect(m.subirImagen).toHaveBeenCalled());
    expect(m.subirImagen.mock.calls[0]![2]).toEqual({ procedencia: "ILUSTRATIVA", detalleProcedencia: undefined });
    await waitFor(() => expect(alCambiar).toHaveBeenCalled());
  });

  it("una fotografía sin marcas se sube como propia sin cambios", async () => {
    m.subirImagen.mockResolvedValue(producto());
    const { entrada } = await preparar();
    await userEvent.upload(entrada, png("Canon EOS 80D"));
    await waitFor(() => expect(m.subirImagen).toHaveBeenCalled());
    expect(m.subirImagen.mock.calls[0]![2]).toEqual({ procedencia: "PROPIA", detalleProcedencia: undefined });
  });

  it("las miniaturas distinguen foto propia, autorizada e ilustrativa", () => {
    const imagenes = (["PROPIA", "AUTORIZADA", "ILUSTRATIVA", null] as const).map((procedencia, orden) => ({ id: `i${orden}`, url: null, textoAlternativo: null, orden, procedencia }));
    render(<GestorImagenes producto={producto({ imagenes })} soloLectura alCambiar={vi.fn()} />);
    expect(screen.getByText("Foto propia")).toBeInTheDocument();
    expect(screen.getByText("Foto autorizada")).toBeInTheDocument();
    expect(screen.getByText("Imagen ilustrativa")).toBeInTheDocument();
    expect(screen.getByText("Procedencia no registrada")).toBeInTheDocument();
  });
});
