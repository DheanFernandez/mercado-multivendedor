import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CONFIG } from '../application/test-doubles.js';
import { PasarelaNoDisponibleError, PasarelaRechazoSolicitudError } from '../domain/errors.js';
import { MercadoPagoAdapter } from './mercado-pago.adapter.js';

/** Servidor HTTP local que imita la API de Mercado Pago (nunca se llama a la API real en las pruebas). */
interface Llamada {
  metodo: string;
  ruta: string;
  cabeceras: IncomingMessage['headers'];
  cuerpo: unknown;
}
let servidor: Server;
let base: string;
let llamadas: Llamada[] = [];
let respuesta: (l: Llamada) => { estado: number; cuerpo: unknown } = () => ({ estado: 200, cuerpo: {} });

beforeAll(async () => {
  servidor = createServer((req, res) => {
    let datos = '';
    req.on('data', (c) => (datos += c));
    req.on('end', () => {
      const l: Llamada = { metodo: req.method!, ruta: req.url!, cabeceras: req.headers, cuerpo: datos ? JSON.parse(datos) : undefined };
      llamadas.push(l);
      const r = respuesta(l);
      res.writeHead(r.estado, { 'Content-Type': 'application/json' }).end(JSON.stringify(r.cuerpo));
    });
  });
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((ok) => servidor.close(() => ok())));
beforeEach(() => (llamadas = []));

const adaptador = () => new MercadoPagoAdapter({ ...CONFIG, apiUrl: base, accessToken: 'TEST-123-secreto' }, fetch, 2_000);
const solicitud = {
  referencia: '00000000-0000-4000-8000-000000000001',
  descripcion: 'Pedido PED-1',
  items: [
    { id: 'sp-a', titulo: 'Puesto A-01 · Frutas', montoCentimos: 2500 },
    { id: 'sp-b', titulo: 'Puesto B-02 · Verduras', montoCentimos: 1999 },
  ],
  venceEn: new Date('2026-12-02T16:00:00Z'),
  urlsRetorno: { exito: 'http://localhost:3002/pedidos/x', pendiente: 'http://localhost:3002/pedidos/x', fallo: 'http://localhost:3002/pedidos/x' },
  urlNotificacion: 'https://api.ejemplo.pe/api/v1/pagos/webhooks/mercado-pago',
  claveIdempotencia: 'checkout:00000000-0000-4000-8000-000000000001',
};

describe('MercadoPagoAdapter (contra un servidor simulado)', () => {
  it('crea la preferencia con importes exactos en PEN, referencia, vencimiento y la clave de idempotencia', async () => {
    respuesta = () => ({ estado: 201, cuerpo: { id: 'pref-1', init_point: 'https://www.mercadopago.com.pe/checkout?p=1', sandbox_init_point: 'https://sandbox.mercadopago.com.pe/checkout?p=1' } });
    const r = await adaptador().crearCheckout(solicitud);
    expect(r).toEqual({ preferenciaId: 'pref-1', urlCheckout: 'https://sandbox.mercadopago.com.pe/checkout?p=1' });
    const [l] = llamadas;
    expect(l).toMatchObject({ metodo: 'POST', ruta: '/checkout/preferences' });
    expect(l!.cabeceras.authorization).toBe('Bearer TEST-123-secreto');
    expect(l!.cabeceras['x-idempotency-key']).toBe(solicitud.claveIdempotencia);
    expect(l!.cuerpo).toMatchObject({
      external_reference: solicitud.referencia,
      items: [
        { id: 'sp-a', quantity: 1, currency_id: 'PEN', unit_price: 25 },
        { id: 'sp-b', quantity: 1, currency_id: 'PEN', unit_price: 19.99 },
      ],
      binary_mode: true,
      expires: true,
      expiration_date_to: '2026-12-02T16:00:00.000Z',
      notification_url: solicitud.urlNotificacion,
    });
    // Con URLs de retorno http (local) no se pide auto_return (Mercado Pago lo rechaza).
    expect(l!.cuerpo).not.toHaveProperty('auto_return');
  });

  it('5xx, 429 o sin conexión ⇒ no disponible; 401/400 ⇒ rechazo; el token nunca aparece en los errores', async () => {
    for (const estado of [500, 503, 429]) {
      respuesta = () => ({ estado, cuerpo: { message: 'falla' } });
      await expect(adaptador().crearCheckout(solicitud)).rejects.toBeInstanceOf(PasarelaNoDisponibleError);
    }
    respuesta = () => ({ estado: 401, cuerpo: { message: 'invalid access token TEST-123-secreto' } });
    const e = await adaptador().crearCheckout(solicitud).catch((x: Error) => x);
    expect(e).toBeInstanceOf(PasarelaRechazoSolicitudError);
    expect(e.message).not.toContain('TEST-123-secreto');
    respuesta = () => ({ estado: 400, cuerpo: { message: 'unit_price invalid' } });
    await expect(adaptador().crearCheckout(solicitud)).rejects.toThrow('unit_price invalid');
    const caido = new MercadoPagoAdapter({ ...CONFIG, apiUrl: 'http://127.0.0.1:1', accessToken: 'TEST-123-secreto' }, fetch, 500);
    const e2 = await caido.consultarPago('1').catch((x: Error) => x);
    expect(e2).toBeInstanceOf(PasarelaNoDisponibleError);
    expect(e2.message).not.toContain('TEST-123-secreto');
  });

  it('consulta un pago con importes exactos; 404 ⇒ null; ids no numéricos ni se consultan', async () => {
    respuesta = (l) =>
      l.ruta === '/v1/payments/123'
        ? { estado: 200, cuerpo: { id: 123, status: 'approved', status_detail: 'accredited', external_reference: solicitud.referencia, transaction_amount: 44.99, currency_id: 'PEN', transaction_amount_refunded: 0 } }
        : { estado: 404, cuerpo: { message: 'not found' } };
    expect(await adaptador().consultarPago('123')).toEqual({ id: '123', estado: 'approved', detalle: 'accredited', referencia: solicitud.referencia, montoCentimos: 4499, moneda: 'PEN', montoReembolsadoCentimos: 0 });
    expect(await adaptador().consultarPago('999')).toBeNull();
    expect(await adaptador().consultarPago('../admin')).toBeNull();
    expect(llamadas.map((l) => l.ruta)).toEqual(['/v1/payments/123', '/v1/payments/999']);
  });

  it('busca por referencia y descarta resultados de otra referencia', async () => {
    respuesta = () => ({
      estado: 200,
      cuerpo: {
        results: [
          { id: 1, status: 'rejected', external_reference: solicitud.referencia, transaction_amount: 44.99, currency_id: 'PEN' },
          { id: 2, status: 'approved', external_reference: 'otra', transaction_amount: 44.99, currency_id: 'PEN' },
        ],
      },
    });
    const r = await adaptador().buscarPagosPorReferencia(solicitud.referencia);
    expect(r.map((p) => p.id)).toEqual(['1']);
    expect(llamadas[0]!.ruta).toContain(`external_reference=${solicitud.referencia}`);
  });

  it('reembolsa con importe exacto y X-Idempotency-Key', async () => {
    respuesta = () => ({ estado: 201, cuerpo: { id: 77, status: 'approved', amount: 12.5 } });
    expect(await adaptador().reembolsar({ pagoProveedorId: '123', montoCentimos: 1250, claveIdempotencia: 'SUBPEDIDO:sp-b' })).toEqual({ id: '77', estado: 'approved', montoCentimos: 1250 });
    expect(llamadas[0]).toMatchObject({ metodo: 'POST', ruta: '/v1/payments/123/refunds', cuerpo: { amount: 12.5 } });
    expect(llamadas[0]!.cabeceras['x-idempotency-key']).toBe('SUBPEDIDO:sp-b');
  });

  it('un importe ilegible de la pasarela nunca coincide con el esperado', () => {
    expect(MercadoPagoAdapter.aPagoProveedor({ id: 1, status: 'approved', transaction_amount: 44.999, currency_id: 'PEN' })!.montoCentimos).toBe(-1);
  });
});
