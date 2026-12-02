import { describe, expect, it } from "vitest";
import { pagoSinResultado, presentarPago, puedePagarEnLinea } from "./pagos";
import type { PagoEnLinea } from "./tipos";

const AHORA = new Date("2026-12-02T15:00:00Z");
const pago = (p: Partial<PagoEnLinea> = {}): PagoEnLinea => ({
  id: "p1",
  pedidoId: "o1",
  estado: "PENDIENTE",
  entorno: "PRUEBA",
  monto: "37.50",
  moneda: "PEN",
  montoReembolsado: "0.00",
  urlCheckout: "https://sandbox.mercadopago.com.pe/checkout?pref=1",
  venceEn: "2026-12-02T15:30:00Z",
  actualizadoEn: "2026-12-02T15:00:00Z",
  ...p,
});

describe("presentarPago", () => {
  it("pendiente con enlace vigente: se puede continuar y verificar, nunca «pagado»", () => {
    const v = presentarPago(pago(), AHORA);
    expect(v).toMatchObject({ titulo: "Pago pendiente", tono: "pendiente", continuar: pago().urlCheckout, verificar: true });
    expect(v.detalle).not.toMatch(/aprob|pagado/i);
  });

  it("un pago de PRUEBA aprobado se presenta siempre como simulado", () => {
    const v = presentarPago(pago({ estado: "APROBADO", urlCheckout: null }), AHORA);
    expect(v.titulo).toBe("Pago de prueba aprobado");
    expect(v.detalle).toMatch(/SIMULADO/);
    expect(v.detalle).toMatch(/no se cobró dinero real/);
    expect(v).toMatchObject({ continuar: null, reintentar: false, tono: "ok" });
  });

  it("rechazado, vencido, cancelado y reembolsado: mensajes y acciones coherentes", () => {
    expect(presentarPago(pago({ estado: "RECHAZADO" }), AHORA)).toMatchObject({ tono: "error", continuar: pago().urlCheckout });
    expect(presentarPago(pago({ estado: "RECHAZADO", urlCheckout: null }), AHORA)).toMatchObject({ reintentar: true, continuar: null });
    expect(presentarPago(pago({ estado: "EXPIRADO", urlCheckout: null }), AHORA)).toMatchObject({ titulo: "Enlace de pago vencido", reintentar: true });
    expect(presentarPago(pago({ estado: "CANCELADO", urlCheckout: null }), AHORA).detalle).toMatch(/No se cobró nada/);
    const r = presentarPago(pago({ estado: "REEMBOLSADO", montoReembolsado: "37.50", urlCheckout: null }), AHORA);
    expect(r.titulo).toBe("Pago de prueba devuelto");
    expect(r.detalle).toMatch(/S\/\s37\.50/);
    expect(r.detalle).toMatch(/sin dinero real/);
  });

  it("un enlace ya vencido no se ofrece para continuar", () => {
    expect(presentarPago(pago({ venceEn: "2026-12-02T14:59:00Z" }), AHORA).continuar).toBeNull();
  });

  it("aprobado con devolución parcial lo dice", () => {
    expect(presentarPago(pago({ estado: "APROBADO", montoReembolsado: "24.00" }), AHORA).detalle).toMatch(/Se devolvieron S\/\s24\.00/);
  });
});

describe("puedePagarEnLinea", () => {
  const esperando = ["ESPERANDO_PAGO", "ESPERANDO_PAGO"] as const;
  it("solo con Mercado Pago disponible y el pedido intacto, sin intento en curso", () => {
    expect(puedePagarEnLinea(true, [...esperando], null)).toBe(true);
    expect(puedePagarEnLinea(false, [...esperando], null)).toBe(false);
    expect(puedePagarEnLinea(true, ["ESPERANDO_PAGO", "EN_PREPARACION"], null)).toBe(false);
    expect(puedePagarEnLinea(true, [...esperando], pago())).toBe(false);
    expect(puedePagarEnLinea(true, ["PAGO_APROBADO", "PAGO_APROBADO"], pago({ estado: "APROBADO" }))).toBe(false);
    expect(puedePagarEnLinea(true, [...esperando], pago({ estado: "EXPIRADO" }))).toBe(true);
  });
});

it("pagoSinResultado: se sigue consultando solo mientras está pendiente o en proceso", () => {
  expect(pagoSinResultado(pago())).toBe(true);
  expect(pagoSinResultado(pago({ estado: "EN_PROCESO" }))).toBe(true);
  expect(pagoSinResultado(pago({ estado: "APROBADO" }))).toBe(false);
  expect(pagoSinResultado(null)).toBe(false);
});
