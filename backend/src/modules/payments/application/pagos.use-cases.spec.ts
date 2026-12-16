import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Actor } from '../../../shared/domain/actor.js';
import { ErrorDeConflicto, ErrorProhibido, ErrorServicioNoDisponible } from '../../../shared/domain/errors.js';
import { plantillaFirma } from '../domain/firma-webhook.js';
import {
  ConciliarPagos,
  ConsultarPagoDelPedido,
  IniciarPagoEnLinea,
  ProcesarNotificacionMercadoPago,
  ProcesarReembolsos,
  SincronizarPago,
  VerificarPagoDelPedido,
  vistaPago,
} from './pagos.use-cases.js';
import { CONFIG, PagosEnMemoria, PasarelaFalsa, PedidosFalsos, ServiciosFalsos, caida } from './test-doubles.js';

const CLIENTE: Actor = { id: 'cliente-1', rol: 'CLIENTE' };
const OTRO_CLIENTE: Actor = { id: 'cliente-2', rol: 'CLIENTE' };
const COMERCIANTE: Actor = { id: 'com-1', rol: 'COMERCIANTE' };

function montar(opciones: { horasReserva?: number; config?: typeof CONFIG } = {}) {
  const s = new ServiciosFalsos();
  const repo = new PagosEnMemoria();
  const pasarela = new PasarelaFalsa();
  const pedidos = PedidosFalsos.crear(s, opciones.horasReserva);
  const config = opciones.config ?? CONFIG;
  const reembolsos = new ProcesarReembolsos(repo, pasarela, s);
  const sincronizar = new SincronizarPago(repo, pedidos, s, reembolsos);
  const conciliar = new ConciliarPagos(repo, pasarela, pedidos, sincronizar, reembolsos, s);
  const iniciar = new IniciarPagoEnLinea(config, pedidos, repo, pasarela, s, conciliar);
  const consultar = new ConsultarPagoDelPedido(config, pedidos, repo);
  const verificar = new VerificarPagoDelPedido(consultar, repo, pasarela, sincronizar, s);
  const webhook = new ProcesarNotificacionMercadoPago(config, repo, pasarela, sincronizar, s);
  return { s, repo, pasarela, pedidos, reembolsos, sincronizar, conciliar, iniciar, consultar, verificar, webhook, pedidoId: pedidos.pedido.id };
}

/** Notificación firmada como lo hace Mercado Pago (o con otra clave, para simular una falsificación). */
function notificacion(s: ServiciosFalsos, dataId: string, requestId: string, clave = CONFIG.webhookSecreto, cuerpo: unknown = { type: 'payment', action: 'payment.updated', data: { id: dataId } }) {
  const ts = String(s.ahora().getTime());
  const v1 = createHmac('sha256', clave).update(plantillaFirma(dataId, requestId, ts)).digest('hex');
  return { xSignature: `ts=${ts},v1=${v1}`, xRequestId: requestId, dataIdQuery: dataId, tipoQuery: 'payment', cuerpo };
}

describe('IniciarPagoEnLinea', () => {
  let m: ReturnType<typeof montar>;
  beforeEach(() => (m = montar()));

  it('crea un intento con el total exacto, un ítem por puesto y un enlace que vence antes que la reserva', async () => {
    const pago = await m.iniciar.ejecutar(CLIENTE, m.pedidoId);
    expect(pago).toMatchObject({ estado: 'PENDIENTE', entorno: 'PRUEBA', montoCentimos: 3750, moneda: 'PEN', preferenciaId: 'pref-1' });
    const [c] = m.pasarela.checkouts;
    expect(c!.referencia).toBe(pago.id);
    expect(c!.items.map((i) => i.montoCentimos)).toEqual([2500, 1250]);
    expect(c!.items.reduce((a, i) => a + i.montoCentimos, 0)).toBe(3750);
    expect(c!.claveIdempotencia).toBe(`checkout:${pago.id}`);
    // 30 min de enlace (la reserva dura 24 h); nunca más allá de la reserva menos 5 min.
    expect(pago.venceEn.getTime() - m.s.ahora().getTime()).toBe(30 * 60_000);
    expect(c!.urlsRetorno.exito).toBe(`http://localhost:3002/pedidos/${m.pedidoId}?pago=retorno`);
    expect(vistaPago(pago, m.s.ahora())).toMatchObject({ monto: '37.50', entorno: 'PRUEBA', urlCheckout: expect.stringContaining('https://') });
  });

  it('es idempotente: repetir devuelve el mismo intento sin crear otro cobro', async () => {
    const a = await m.iniciar.ejecutar(CLIENTE, m.pedidoId);
    const b = await m.iniciar.ejecutar(CLIENTE, m.pedidoId);
    expect(b.id).toBe(a.id);
    expect(m.pasarela.checkouts).toHaveLength(1);
    expect(m.repo.pagos.size).toBe(1);
  });

  it('bajo concurrencia nunca crea dos intentos activos para el mismo pedido', async () => {
    const r = await Promise.allSettled(Array.from({ length: 8 }, () => m.iniciar.ejecutar(CLIENTE, m.pedidoId)));
    const activos = [...m.repo.pagos.values()].filter((p) => p.estado === 'PENDIENTE');
    expect(activos).toHaveLength(1);
    expect(m.pasarela.checkouts).toHaveLength(1);
    for (const x of r) {
      if (x.status === 'fulfilled') expect(x.value.id).toBe(activos[0]!.id);
      else expect(x.reason).toBeInstanceOf(ErrorDeConflicto);
    }
  });

  it('solo el cliente dueño, solo con los pagos activos y solo con la reserva vigente y sin tocar', async () => {
    await expect(m.iniciar.ejecutar(COMERCIANTE, m.pedidoId)).rejects.toBeInstanceOf(ErrorProhibido);
    await expect(m.iniciar.ejecutar(OTRO_CLIENTE, m.pedidoId)).rejects.toThrow('no existe');
    const apagado = montar({ config: { ...CONFIG, entorno: null } });
    await expect(apagado.iniciar.ejecutar(CLIENTE, apagado.pedidoId)).rejects.toBeInstanceOf(ErrorServicioNoDisponible);
    const corta = montar({ horasReserva: 0.2 }); // 12 min < 15 min de margen
    await expect(corta.iniciar.ejecutar(CLIENTE, corta.pedidoId)).rejects.toThrow('vence pronto');
    m.pedidos.pedido.subpedidos[0]!.estado = 'EN_PREPARACION';
    await expect(m.iniciar.ejecutar(CLIENTE, m.pedidoId)).rejects.toThrow('ya no se puede pagar');
    expect(m.pasarela.checkouts).toHaveLength(0);
  });

  it('si la pasarela falla, el intento se cierra (sin cobro) y se puede reintentar', async () => {
    m.pasarela.fallarCheckout = caida();
    await expect(m.iniciar.ejecutar(CLIENTE, m.pedidoId)).rejects.toBeInstanceOf(ErrorServicioNoDisponible);
    expect([...m.repo.pagos.values()].map((p) => p.estado)).toEqual(['CANCELADO']);
    m.pasarela.fallarCheckout = null;
    const pago = await m.iniciar.ejecutar(CLIENTE, m.pedidoId);
    expect(pago.estado).toBe('PENDIENTE');
    expect(m.repo.pagos.size).toBe(2);
  });

  it('un enlace vencido se concilia y se cierra antes de abrir otro', async () => {
    const a = await m.iniciar.ejecutar(CLIENTE, m.pedidoId);
    m.s.avanzar(31 * 60_000);
    const b = await m.iniciar.ejecutar(CLIENTE, m.pedidoId);
    expect(b.id).not.toBe(a.id);
    expect(m.repo.pagos.get(a.id)!.estado).toBe('EXPIRADO');
  });
});

describe('SincronizarPago (estado real consultado a la pasarela)', () => {
  let m: ReturnType<typeof montar>;
  let pagoId: string;
  beforeEach(async () => {
    m = montar();
    pagoId = (await m.iniciar.ejecutar(CLIENTE, m.pedidoId)).id;
  });

  it('aprobado con el importe exacto: pago APROBADO y todos los puestos PAGO_APROBADO; repetir no cambia nada', async () => {
    m.pasarela.registrarPago({ id: '9001', referencia: pagoId });
    expect(await m.sincronizar.aplicar((await m.pasarela.consultarPago('9001'))!, 'PRUEBA')).toBe('APROBADO');
    expect(await m.sincronizar.aplicar((await m.pasarela.consultarPago('9001'))!, 'PRUEBA')).toBe('SIN_CAMBIOS');
    expect(m.repo.pagos.get(pagoId)).toMatchObject({ estado: 'APROBADO', pagoProveedorId: '9001' });
    expect(m.pedidos.pedido.subpedidos.map((s) => s.estado)).toEqual(['PAGO_APROBADO', 'PAGO_APROBADO']);
    expect(m.pedidos.aprobaciones).toBe(1);
    expect(m.pasarela.reembolsos).toHaveLength(0);
  });

  it('importe o moneda distintos: no se aprueba nada y se devuelve el cobro completo', async () => {
    m.pasarela.registrarPago({ id: '9002', referencia: pagoId, montoCentimos: 100 });
    expect(await m.sincronizar.aplicar((await m.pasarela.consultarPago('9002'))!, 'PRUEBA')).toBe('IMPORTE_NO_COINCIDE');
    expect(m.repo.pagos.get(pagoId)!.estado).toBe('PENDIENTE');
    expect(m.pedidos.aprobaciones).toBe(0);
    expect(m.pasarela.reembolsos).toEqual([{ pagoProveedorId: '9002', montoCentimos: 100, claveIdempotencia: 'TOTAL:9002' }]);
    m.pasarela.registrarPago({ id: '9003', referencia: pagoId, moneda: 'USD' });
    expect(await m.sincronizar.aplicar((await m.pasarela.consultarPago('9003'))!, 'PRUEBA')).toBe('IMPORTE_NO_COINCIDE');
  });

  it('aprobado con la reserva vencida: compensación (se anula lo pendiente y se devuelve todo), nunca APROBADO', async () => {
    m.pedidos.pedido.reservaVenceEn = new Date(m.s.ahora().getTime() - 1);
    m.pasarela.registrarPago({ id: '9004', referencia: pagoId });
    expect(await m.sincronizar.aplicar((await m.pasarela.consultarPago('9004'))!, 'PRUEBA')).toBe('COMPENSADO');
    expect(m.pedidos.pedido.subpedidos.map((s) => s.estado)).toEqual(['CANCELADO', 'CANCELADO']);
    expect(m.pasarela.reembolsos).toEqual([{ pagoProveedorId: '9004', montoCentimos: 3750, claveIdempotencia: 'TOTAL:9004' }]);
    expect(m.repo.pagos.get(pagoId)).toMatchObject({ estado: 'REEMBOLSADO', montoReembolsadoCentimos: 3750 });
    // La misma notificación otra vez no pide un segundo reembolso.
    expect(await m.sincronizar.aplicar((await m.pasarela.consultarPago('9004'))!, 'PRUEBA')).toBe('SIN_CAMBIOS');
    expect(m.pasarela.reembolsos).toHaveLength(1);
  });

  it('aprobado cuando un puesto ya empezó a prepararlo (pago al recoger): se devuelve el dinero sin cancelar el pedido', async () => {
    m.pedidos.pedido.subpedidos[1]!.estado = 'EN_PREPARACION';
    m.pasarela.registrarPago({ id: '9005', referencia: pagoId });
    expect(await m.sincronizar.aplicar((await m.pasarela.consultarPago('9005'))!, 'PRUEBA')).toBe('COMPENSADO');
    expect(m.pedidos.pedido.subpedidos.map((s) => s.estado)).toEqual(['ESPERANDO_PAGO', 'EN_PREPARACION']);
    expect(m.pedidos.anulaciones).toBe(0);
    expect(m.pasarela.reembolsos).toHaveLength(1);
  });

  it('un segundo cobro aprobado para el mismo intento es un duplicado y se devuelve', async () => {
    m.pasarela.registrarPago({ id: '9006', referencia: pagoId });
    m.pasarela.registrarPago({ id: '9007', referencia: pagoId });
    await m.sincronizar.aplicar((await m.pasarela.consultarPago('9006'))!, 'PRUEBA');
    expect(await m.sincronizar.aplicar((await m.pasarela.consultarPago('9007'))!, 'PRUEBA')).toBe('DUPLICADO');
    expect(m.repo.pagos.get(pagoId)).toMatchObject({ estado: 'APROBADO', pagoProveedorId: '9006', montoReembolsadoCentimos: 0 });
    expect(m.pasarela.reembolsos.map((r) => r.pagoProveedorId)).toEqual(['9007']);
  });

  it('rechazado y luego aprobado (reintento en el mismo checkout): queda aprobado', async () => {
    m.pasarela.registrarPago({ id: '9008', referencia: pagoId, estado: 'rejected', detalle: 'cc_rejected_other_reason' });
    expect(await m.sincronizar.aplicar((await m.pasarela.consultarPago('9008'))!, 'PRUEBA')).toBe('CAMBIO_ESTADO');
    expect(m.repo.pagos.get(pagoId)!.estado).toBe('RECHAZADO');
    m.pasarela.registrarPago({ id: '9009', referencia: pagoId });
    expect(await m.sincronizar.aplicar((await m.pasarela.consultarPago('9009'))!, 'PRUEBA')).toBe('APROBADO');
  });

  it('ignora pagos ajenos y estados desconocidos', async () => {
    m.pasarela.registrarPago({ id: '9010', referencia: 'no-es-un-uuid' });
    expect(await m.sincronizar.aplicar((await m.pasarela.consultarPago('9010'))!, 'PRUEBA')).toBe('AJENO');
    m.pasarela.registrarPago({ id: '9011', referencia: pagoId, estado: 'estado_nuevo_de_la_api' });
    expect(await m.sincronizar.aplicar((await m.pasarela.consultarPago('9011'))!, 'PRUEBA')).toBe('ESTADO_DESCONOCIDO');
    expect(m.repo.pagos.get(pagoId)!.estado).toBe('PENDIENTE');
  });
});

describe('Webhook de Mercado Pago', () => {
  let m: ReturnType<typeof montar>;
  let pagoId: string;
  beforeEach(async () => {
    m = montar();
    pagoId = (await m.iniciar.ejecutar(CLIENTE, m.pedidoId)).id;
    m.pasarela.registrarPago({ id: '7001', referencia: pagoId });
  });

  it('una notificación falsificada (otra clave) se rechaza sin consultar a la pasarela ni tocar el pago', async () => {
    const r = await m.webhook.ejecutar(notificacion(m.s, '7001', 'req-falsa', 'clave-del-atacante'));
    expect(r).toEqual({ estado: 'FIRMA_INVALIDA', motivo: 'NO_COINCIDE' });
    expect(m.pasarela.consultas).toBe(0);
    expect(m.repo.pagos.get(pagoId)!.estado).toBe('PENDIENTE');
    expect([...m.repo.notificaciones.values()][0]).toMatchObject({ firmaValida: false, resultado: 'FIRMA_INVALIDA' });
  });

  it('una notificación sin firma o reenviada fuera de plazo se rechaza', async () => {
    expect(await m.webhook.ejecutar({ ...notificacion(m.s, '7001', 'r1'), xSignature: undefined })).toMatchObject({ estado: 'FIRMA_INVALIDA', motivo: 'SIN_FIRMA' });
    const vieja = notificacion(m.s, '7001', 'r2');
    m.s.avanzar(11 * 60_000);
    expect(await m.webhook.ejecutar(vieja)).toMatchObject({ estado: 'FIRMA_INVALIDA', motivo: 'FUERA_DE_PLAZO' });
  });

  it('firmada: el estado sale de la API, no del cuerpo de la notificación', async () => {
    m.pasarela.registrarPago({ id: '7001', referencia: pagoId, estado: 'rejected' });
    const engañosa = notificacion(m.s, '7001', 'req-1', CONFIG.webhookSecreto, { type: 'payment', data: { id: '7001' }, status: 'approved' });
    expect(await m.webhook.ejecutar(engañosa)).toEqual({ estado: 'PROCESADA', detalle: 'CAMBIO_ESTADO' });
    expect(m.repo.pagos.get(pagoId)!.estado).toBe('RECHAZADO');
  });

  it('procesa una vez: el reenvío con el mismo x-request-id es un duplicado', async () => {
    expect(await m.webhook.ejecutar(notificacion(m.s, '7001', 'req-2'))).toEqual({ estado: 'PROCESADA', detalle: 'APROBADO' });
    expect(await m.webhook.ejecutar(notificacion(m.s, '7001', 'req-2'))).toEqual({ estado: 'DUPLICADA' });
    expect(m.pedidos.aprobaciones).toBe(1);
  });

  it('si la pasarela no responde, falla (Mercado Pago reintentará) y el pago queda igual', async () => {
    m.pasarela.consultarPago = async () => {
      throw caida();
    };
    await expect(m.webhook.ejecutar(notificacion(m.s, '7001', 'req-3'))).rejects.toBeInstanceOf(ErrorServicioNoDisponible);
    expect(m.repo.pagos.get(pagoId)!.estado).toBe('PENDIENTE');
  });

  it('ignora tipos que no son pagos', async () => {
    const n = notificacion(m.s, '7001', 'req-4', CONFIG.webhookSecreto, { type: 'merchant_order', data: { id: '7001' } });
    expect(await m.webhook.ejecutar({ ...n, tipoQuery: undefined })).toMatchObject({ estado: 'IGNORADA' });
    expect(m.pasarela.consultas).toBe(0);
  });
});

describe('Retorno del checkout, conciliación y reembolsos', () => {
  let m: ReturnType<typeof montar>;
  let pagoId: string;
  beforeEach(async () => {
    m = montar();
    pagoId = (await m.iniciar.ejecutar(CLIENTE, m.pedidoId)).id;
  });

  it('volver del checkout no marca nada pagado: solo cuenta lo que dice la API', async () => {
    expect((await m.verificar.ejecutar(CLIENTE, m.pedidoId)).estado).toBe('PENDIENTE');
    m.pasarela.registrarPago({ id: '5001', referencia: pagoId });
    m.s.avanzar(11_000);
    expect((await m.verificar.ejecutar(CLIENTE, m.pedidoId)).estado).toBe('APROBADO');
    await expect(m.verificar.ejecutar(OTRO_CLIENTE, m.pedidoId)).rejects.toThrow('no existe');
  });

  it('la conciliación recupera un webhook perdido y expira los intentos vencidos sin cobro', async () => {
    m.pasarela.registrarPago({ id: '5002', referencia: pagoId });
    m.s.avanzar(60_000);
    await m.conciliar.ejecutar();
    expect(m.repo.pagos.get(pagoId)!.estado).toBe('APROBADO');

    const n = montar();
    const otro = (await n.iniciar.ejecutar(CLIENTE, n.pedidoId)).id;
    n.s.avanzar(31 * 60_000);
    expect(await n.conciliar.ejecutar()).toMatchObject({ revisados: 1, cerrados: 1 });
    expect(n.repo.pagos.get(otro)!.estado).toBe('EXPIRADO');
    expect(n.pedidos.pedido.subpedidos.map((s) => s.estado)).toEqual(['ESPERANDO_PAGO', 'ESPERANDO_PAGO']);
  });

  it('un puesto que cancela su parte de un pedido pagado provoca la devolución de ESE subtotal, una sola vez', async () => {
    m.pasarela.registrarPago({ id: '5003', referencia: pagoId });
    await m.sincronizar.aplicar((await m.pasarela.consultarPago('5003'))!, 'PRUEBA');
    m.repo.subpedidosCerrados.push({ pagoId, subpedidos: [{ id: 'sp-b', subtotalCentimos: 1250, estado: 'CANCELADO' }] });
    await m.conciliar.ejecutar();
    await m.conciliar.ejecutar();
    expect(m.pasarela.reembolsos).toEqual([{ pagoProveedorId: '5003', montoCentimos: 1250, claveIdempotencia: 'SUBPEDIDO:sp-b' }]);
    expect(m.repo.pagos.get(pagoId)).toMatchObject({ estado: 'APROBADO', montoReembolsadoCentimos: 1250 });
  });

  it('un reembolso que falla por caída se reintenta después; uno rechazado queda FALLIDO para revisión', async () => {
    m.pedidos.pedido.reservaVenceEn = new Date(m.s.ahora().getTime() - 1);
    m.pasarela.fallarReembolso = caida();
    m.pasarela.registrarPago({ id: '5004', referencia: pagoId });
    expect(await m.sincronizar.aplicar((await m.pasarela.consultarPago('5004'))!, 'PRUEBA')).toBe('COMPENSADO');
    expect([...m.repo.reembolsos.values()][0]).toMatchObject({ estado: 'SOLICITADO', intentos: 1 });
    m.pasarela.fallarReembolso = null;
    expect(await m.reembolsos.ejecutar()).toMatchObject({ aprobados: 1 });
    expect(m.repo.pagos.get(pagoId)!.estado).toBe('REEMBOLSADO');

    const n = montar();
    const otro = (await n.iniciar.ejecutar(CLIENTE, n.pedidoId)).id;
    n.pedidos.pedido.reservaVenceEn = new Date(n.s.ahora().getTime() - 1);
    n.pasarela.fallarReembolso = new ErrorDeConflicto('Mercado Pago rechazó la solicitud (400)');
    n.pasarela.registrarPago({ id: '5005', referencia: otro });
    await n.sincronizar.aplicar((await n.pasarela.consultarPago('5005'))!, 'PRUEBA');
    expect([...n.repo.reembolsos.values()][0]).toMatchObject({ estado: 'FALLIDO' });
    expect(n.repo.eventos.some((e) => e.tipo === 'REEMBOLSO_FALLIDO')).toBe(true);
  });

  it('el cliente ve el último intento; sin intentos, null; con los pagos desactivados no consulta la tabla', async () => {
    expect((await m.consultar.ejecutar(CLIENTE, m.pedidoId))!.id).toBe(pagoId);
    const n = montar();
    expect(await n.consultar.ejecutar(CLIENTE, n.pedidoId)).toBeNull();
    const apagado = new ConsultarPagoDelPedido({ ...CONFIG, entorno: null }, m.pedidos, m.repo);
    expect(await apagado.ejecutar(CLIENTE, m.pedidoId)).toBeNull();
  });
});
