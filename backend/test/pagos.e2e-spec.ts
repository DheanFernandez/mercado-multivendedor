/**
 * Pagos en línea por HTTP (ADR-005) con la aplicación en memoria y SIN credenciales de Mercado Pago (como hoy en
 * desarrollo y en producción): la opción no se ofrece, no se puede iniciar un pago y el webhook rechaza todo sin escribir.
 */
import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { U, bearer, crearAppEnMemoria, uid } from './helpers/app-en-memoria.js';

describe('Pagos en línea (HTTP, pagos desactivados)', () => {
  let app: INestApplication;
  let h: Awaited<ReturnType<typeof crearAppEnMemoria>>;
  beforeAll(async () => {
    h = await crearAppEnMemoria();
    app = h.app;
  });
  afterAll(async () => app?.close());

  it('la disponibilidad es pública y no expone credenciales', async () => {
    const r = await request(app.getHttpServer()).get('/api/v1/pagos/disponibilidad');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ mercadoPago: { disponible: false, entorno: null } });
  });

  it('iniciar, consultar y verificar exigen sesión; administrar exige ser administrador', async () => {
    const pedido = uid(900);
    expect((await request(app.getHttpServer()).post(`/api/v1/pedidos/${pedido}/pago-en-linea`)).status).toBe(401);
    expect((await request(app.getHttpServer()).get(`/api/v1/pedidos/${pedido}/pago-en-linea`)).status).toBe(401);
    expect((await request(app.getHttpServer()).post(`/api/v1/pedidos/${pedido}/pago-en-linea/verificacion`)).status).toBe(401);
    expect((await request(app.getHttpServer()).get('/api/v1/admin/pagos')).status).toBe(401);
    expect((await request(app.getHttpServer()).get('/api/v1/admin/pagos').set(bearer(U.CLIENTE))).status).toBe(403);
    expect((await request(app.getHttpServer()).post('/api/v1/admin/pagos/conciliacion').set(bearer(U.COM_A))).status).toBe(403);
  });

  it('sin credenciales de prueba configuradas, un cliente no puede iniciar un pago (503) y un comerciante nunca (403)', async () => {
    const pedido = uid(900);
    const r = await request(app.getHttpServer()).post(`/api/v1/pedidos/${pedido}/pago-en-linea`).set(bearer(U.CLIENTE));
    expect(r.status).toBe(503);
    expect(r.body).toMatchObject({ codigo: 'SERVICIO_NO_DISPONIBLE', mensaje: expect.stringMatching(/pagar al recoger/) });
    expect((await request(app.getHttpServer()).post(`/api/v1/pedidos/${pedido}/pago-en-linea`).set(bearer(U.COM_A))).status).toBe(403);
  });

  it('el webhook es público pero rechaza (401) cualquier notificación sin firma válida', async () => {
    const r = await request(app.getHttpServer())
      .post('/api/v1/pagos/webhooks/mercado-pago?data.id=123&type=payment')
      .set('x-signature', 'ts=1764700000000,v1=' + 'a'.repeat(64))
      .set('x-request-id', 'req-falsa')
      .send({ type: 'payment', action: 'payment.updated', data: { id: '123' } });
    expect(r.status).toBe(401);
    expect(r.body).toMatchObject({ codigo: 'NO_AUTENTICADO', mensaje: expect.stringMatching(/firma no válida/) });
  });
});
