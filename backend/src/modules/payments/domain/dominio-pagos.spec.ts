import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { leerConfiguracionPagos } from '../application/configuracion.js';
import { EstadoPago, estadoDesdeProveedor, puedeTransicionarPago } from './estado-pago.js';
import { plantillaFirma, verificarFirmaMercadoPago } from './firma-webhook.js';
import { centimosDesdeImporte, numeroApiDesdeCentimos, textoDesdeCentimos } from './importes.js';

describe('importes de la pasarela (céntimos enteros, sin coma flotante)', () => {
  it('convierte por texto, sin errores de redondeo', () => {
    expect(centimosDesdeImporte(24.5)).toBe(2450);
    expect(centimosDesdeImporte('24.50')).toBe(2450);
    // Un resultado de coma flotante «sucio» (0.30000000000000004) se rechaza en lugar de redondearse en silencio.
    expect(() => centimosDesdeImporte(0.1 + 0.2)).toThrow();
    expect(centimosDesdeImporte(1234567.89)).toBe(123456789);
    expect(textoDesdeCentimos(5)).toBe('0.05');
    expect(numeroApiDesdeCentimos(1999)).toBe(19.99);
    // Ida y vuelta exacta para todos los céntimos de 0 a 10 000.
    for (let c = 0; c <= 10_000; c++) expect(centimosDesdeImporte(numeroApiDesdeCentimos(c))).toBe(c);
  });

  it('rechaza importes ambiguos o negativos', () => {
    for (const malo of [-1, '1.234', 1e21, Number.NaN, '1e3', '', null, '01.00', 24.567]) expect(() => centimosDesdeImporte(malo), String(malo)).toThrow();
  });
});

describe('firma de las notificaciones de Mercado Pago', () => {
  const secreto = 'secreto-de-prueba';
  const ahoraMs = 1_764_700_000_000;
  const firmar = (dataId: string | undefined, requestId: string | undefined, ts: string, clave = secreto) =>
    `ts=${ts},v1=${createHmac('sha256', clave).update(plantillaFirma(dataId, requestId, ts)).digest('hex')}`;

  it('construye la plantilla oficial (id en minúsculas si es alfanumérico, partes ausentes omitidas)', () => {
    expect(plantillaFirma('123', 'req-1', '99')).toBe('id:123;request-id:req-1;ts:99;');
    expect(plantillaFirma('ABC123', 'r', '1')).toBe('id:abc123;request-id:r;ts:1;');
    expect(plantillaFirma(undefined, 'r', '1')).toBe('request-id:r;ts:1;');
    expect(plantillaFirma('5', undefined, '1')).toBe('id:5;ts:1;');
  });

  it('acepta una firma válida y dentro de plazo', () => {
    const ts = String(ahoraMs - 1000);
    const r = verificarFirmaMercadoPago({ xSignature: firmar('123', 'req-1', ts), xRequestId: 'req-1', dataId: '123', secreto, ahoraMs, toleranciaMs: 600_000 });
    expect(r).toEqual({ valida: true, tsMs: ahoraMs - 1000 });
  });

  it('rechaza firmas falsas, alteradas, sin secreto, mal formadas o antiguas', () => {
    const ts = String(ahoraMs);
    const base = { xRequestId: 'req-1', dataId: '123', secreto, ahoraMs, toleranciaMs: 600_000 };
    expect(verificarFirmaMercadoPago({ ...base, xSignature: firmar('123', 'req-1', ts, 'otra-clave') })).toMatchObject({ valida: false, motivo: 'NO_COINCIDE' });
    expect(verificarFirmaMercadoPago({ ...base, dataId: '124', xSignature: firmar('123', 'req-1', ts) })).toMatchObject({ valida: false, motivo: 'NO_COINCIDE' });
    expect(verificarFirmaMercadoPago({ ...base, xRequestId: 'req-2', xSignature: firmar('123', 'req-1', ts) })).toMatchObject({ valida: false, motivo: 'NO_COINCIDE' });
    expect(verificarFirmaMercadoPago({ ...base, xSignature: undefined })).toMatchObject({ valida: false, motivo: 'SIN_FIRMA' });
    expect(verificarFirmaMercadoPago({ ...base, secreto: '', xSignature: firmar('123', 'req-1', ts) })).toMatchObject({ valida: false, motivo: 'SIN_SECRETO' });
    expect(verificarFirmaMercadoPago({ ...base, xSignature: 'ts=abc,v1=zz' })).toMatchObject({ valida: false, motivo: 'FORMATO' });
    const viejo = String(ahoraMs - 3_600_000);
    expect(verificarFirmaMercadoPago({ ...base, xSignature: firmar('123', 'req-1', viejo) })).toMatchObject({ valida: false, motivo: 'FUERA_DE_PLAZO' });
  });
});

describe('estados del pago', () => {
  it('traduce los estados de la pasarela y desconoce los demás', () => {
    expect(estadoDesdeProveedor('approved')).toBe(EstadoPago.APROBADO);
    expect(estadoDesdeProveedor('in_process')).toBe(EstadoPago.EN_PROCESO);
    expect(estadoDesdeProveedor('rejected')).toBe(EstadoPago.RECHAZADO);
    expect(estadoDesdeProveedor('refunded')).toBe(EstadoPago.REEMBOLSADO);
    expect(estadoDesdeProveedor('inventado')).toBeNull();
  });

  it('un pago reembolsado es final y uno aprobado solo puede reembolsarse', () => {
    for (const e of Object.values(EstadoPago)) expect(puedeTransicionarPago(EstadoPago.REEMBOLSADO, e)).toBe(false);
    expect(puedeTransicionarPago(EstadoPago.APROBADO, EstadoPago.RECHAZADO)).toBe(false);
    expect(puedeTransicionarPago(EstadoPago.APROBADO, EstadoPago.REEMBOLSADO)).toBe(true);
    expect(puedeTransicionarPago(EstadoPago.EXPIRADO, EstadoPago.APROBADO)).toBe(true);
  });
});

describe('configuración de pagos (solo entorno de prueba)', () => {
  const ok = { MERCADOPAGO_ENTORNO: 'prueba', MERCADOPAGO_ACCESS_TOKEN: 'TEST-x', MERCADOPAGO_WEBHOOK_SECRET: 's', FRONTEND_URL: 'http://localhost:3002' };

  it('sin variables: desactivado y sin problemas', () => {
    expect(leerConfiguracionPagos({})).toMatchObject({ config: { entorno: null }, problemas: [] });
  });

  it('prueba con credenciales completas: activo', () => {
    const { config, problemas } = leerConfiguracionPagos(ok);
    expect(problemas).toEqual([]);
    expect(config).toMatchObject({ entorno: 'PRUEBA', apiUrl: 'https://api.mercadopago.com', campoUrlCheckout: 'sandbox_init_point', notificacionUrl: null });
  });

  it('producción nunca se activa; faltas de credenciales o URLs inseguras lo desactivan', () => {
    expect(leerConfiguracionPagos({ ...ok, MERCADOPAGO_ENTORNO: 'produccion' }).config.entorno).toBeNull();
    expect(leerConfiguracionPagos({ ...ok, MERCADOPAGO_WEBHOOK_SECRET: '' }).config.entorno).toBeNull();
    expect(leerConfiguracionPagos({ ...ok, MERCADOPAGO_API_URL: 'http://api.ejemplo.com' }).config.entorno).toBeNull();
    expect(leerConfiguracionPagos({ ...ok, MERCADOPAGO_NOTIFICACION_URL: 'http://localhost:3100/x' }).config.entorno).toBeNull();
    expect(leerConfiguracionPagos({ ...ok, MERCADOPAGO_API_URL: 'http://127.0.0.1:9999' }).config.entorno).toBe('PRUEBA');
  });

  it('los mensajes de configuración nunca contienen las credenciales', () => {
    const { problemas } = leerConfiguracionPagos({ ...ok, MERCADOPAGO_ACCESS_TOKEN: 'TEST-SECRETO-123', MERCADOPAGO_API_URL: 'ftp://x' });
    expect(problemas.join(' ')).not.toContain('TEST-SECRETO-123');
  });
});
