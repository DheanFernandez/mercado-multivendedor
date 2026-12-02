import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PagoEnLinea, Pedido } from "@/lib/tipos";

const api = vi.hoisted(() => ({
  disponibilidadPagos: vi.fn(),
  obtenerPagoEnLinea: vi.fn(),
  verificarPagoEnLinea: vi.fn(),
  iniciarPagoEnLinea: vi.fn(),
}));
vi.mock("@/lib/api", async (original) => ({ ...(await original<typeof import("@/lib/api")>()), ...api }));

import { PanelPagoEnLinea, usePagoEnLinea } from "./PagoEnLinea";

const pago = (p: Partial<PagoEnLinea> = {}): PagoEnLinea => ({
  id: "p1",
  pedidoId: "o1",
  estado: "PENDIENTE",
  entorno: "PRUEBA",
  monto: "37.50",
  moneda: "PEN",
  montoReembolsado: "0.00",
  urlCheckout: "https://sandbox.mercadopago.com.pe/checkout?pref=1",
  venceEn: new Date(Date.now() + 600_000).toISOString(),
  actualizadoEn: new Date().toISOString(),
  ...p,
});
const pedido = { id: "o1", subpedidos: [{ estado: "ESPERANDO_PAGO" }, { estado: "ESPERANDO_PAGO" }] } as unknown as Pedido;

function Panel({ retorno = false, alCambiar = () => undefined }: { retorno?: boolean; alCambiar?: () => void }) {
  const estado = usePagoEnLinea("o1", retorno, alCambiar);
  return <PanelPagoEnLinea pedido={pedido} estado={estado} />;
}

beforeEach(() => {
  vi.clearAllMocks();
  api.disponibilidadPagos.mockResolvedValue({ mercadoPago: { disponible: true, entorno: "PRUEBA" } });
});

describe("PanelPagoEnLinea", () => {
  it("sin Mercado Pago disponible y sin intentos no muestra nada", async () => {
    api.disponibilidadPagos.mockResolvedValue({ mercadoPago: { disponible: false, entorno: null } });
    api.obtenerPagoEnLinea.mockResolvedValue({ pago: null });
    const { container } = render(<Panel />);
    await waitFor(() => expect(api.obtenerPagoEnLinea).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("ofrece pagar en línea un pedido intacto, siempre etiquetado como prueba", async () => {
    api.obtenerPagoEnLinea.mockResolvedValue({ pago: null });
    render(<Panel />);
    expect(await screen.findByRole("button", { name: "Pagar con Mercado Pago" })).toBeInTheDocument();
    expect(screen.getByText("Modo de prueba · sin dinero real")).toBeInTheDocument();
  });

  it("volver del checkout NO marca nada como pagado: solo cuenta lo que responde el backend", async () => {
    api.obtenerPagoEnLinea.mockResolvedValue({ pago: pago() });
    api.verificarPagoEnLinea.mockResolvedValue({ pago: pago({ estado: "RECHAZADO", urlCheckout: null }) });
    render(<Panel retorno />);
    expect(await screen.findByRole("heading", { name: "Pago rechazado" })).toBeInTheDocument();
    expect(api.verificarPagoEnLinea).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/aprobado/i)).not.toBeInTheDocument();
  });

  it("cuando el backend confirma la aprobación, lo muestra como pago de PRUEBA y recarga el pedido", async () => {
    const alCambiar = vi.fn();
    api.obtenerPagoEnLinea.mockResolvedValue({ pago: pago() });
    api.verificarPagoEnLinea.mockResolvedValue({ pago: pago({ estado: "APROBADO", urlCheckout: null }) });
    render(<Panel retorno alCambiar={alCambiar} />);
    expect(await screen.findByRole("heading", { name: "Pago de prueba aprobado" })).toBeInTheDocument();
    expect(screen.getByText(/no se cobró dinero real/)).toBeInTheDocument();
    expect(alCambiar).toHaveBeenCalledTimes(1);
  });

  it("sin volver del checkout no consulta a Mercado Pago por su cuenta", async () => {
    api.obtenerPagoEnLinea.mockResolvedValue({ pago: pago() });
    const { result } = renderHook(() => usePagoEnLinea("o1", false, () => undefined));
    await waitFor(() => expect(result.current.cargado).toBe(true));
    await act(async () => undefined);
    expect(api.verificarPagoEnLinea).not.toHaveBeenCalled();
  });
});
