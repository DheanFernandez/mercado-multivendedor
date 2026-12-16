/**
 * Promociones por HTTP: el comerciante pone un precio de oferta, un regalo o un descuento en otro producto; el catálogo público y el
 * carrito del cliente los muestran. Aplicación real con repositorios en memoria (sin base de datos ni Supabase).
 */
import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Producto } from '../src/modules/products/domain/producto.entity.js';
import { U, bearer, crearAppEnMemoria, uid } from './helpers/app-en-memoria.js';

describe('Promociones (HTTP)', () => {
  let app: INestApplication;
  let h: Awaited<ReturnType<typeof crearAppEnMemoria>>;
  const http = () => request(app.getHttpServer());
  const titular = bearer(U.COM_A);
  const ajeno = bearer(U.COM_B);
  const cliente = bearer(U.CLIENTE);
  const MANGO = uid(501); // puesto A, S/ 6.50, kg
  const PALTA = uid(510); // puesto A, S/ 8.50, kg
  const HUEVOS = uid(511); // puesto A, S/ 0.50, unidad
  const PAPA = uid(512); // puesto B
  const ruta = (id: string) => `/api/v1/productos/${id}/promocion`;

  const publicar = async (id: string, puestoId: string, nombre: string, precio: string, unidadVenta: 'KILOGRAMO' | 'UNIDAD' = 'KILOGRAMO') => {
    const p = Producto.crear({ id, puestoId, categoriaId: h.ids.categoria, nombre, precio, unidadVenta });
    p.publicar();
    await h.productos.guardar(p);
  };
  const stock = (productoId: string, puestoId: string, delta: number) => h.inventario.variarStock({ productoId, puestoId, tipo: 'INGRESO', delta, motivo: null, actorId: uid(U.COM_A) });

  beforeAll(async () => {
    h = await crearAppEnMemoria();
    app = h.app;
    const mango = (await h.productos.buscarPorId(MANGO))!;
    mango.publicar();
    await h.productos.guardar(mango);
    await publicar(PALTA, h.ids.puestoA, 'Palta fuerte', '8.50');
    await publicar(HUEVOS, h.ids.puestoA, 'Huevos', '0.50', 'UNIDAD');
    await publicar(PAPA, h.ids.puestoB, 'Papa', '3.50');
    for (const [id, puesto, n] of [[MANGO, h.ids.puestoA, 50], [PALTA, h.ids.puestoA, 50], [HUEVOS, h.ids.puestoA, 100], [PAPA, h.ids.puestoB, 50]] as const) await stock(id, puesto, n);
  });
  afterAll(() => app.close());

  it('sin autenticar: 401; cliente, personal y otro comerciante: 403 (la oferta ajena no se toca)', async () => {
    await http().put(ruta(PALTA)).send({ tipo: 'PRECIO_OFERTA', precioOferta: '6.90' }).expect(401);
    for (const n of [U.CLIENTE, U.TRABAJADOR, U.ADMIN, U.COM_B]) {
      await http().put(ruta(PALTA)).set(bearer(n)).send({ tipo: 'PRECIO_OFERTA', precioOferta: '6.90' }).expect(403);
      await http().delete(ruta(PALTA)).set(bearer(n)).expect(403);
    }
    await http().get('/api/v1/promociones').set(cliente).expect(403);
  });

  it('con un par de datos el comerciante pone la oferta; precio inválido: 400; producto inexistente: 404', async () => {
    const r = await http().put(ruta(PALTA)).set(titular).send({ tipo: 'PRECIO_OFERTA', precioOferta: '6.90' }).expect(200);
    expect(r.body).toMatchObject({ productoId: PALTA, tipo: 'PRECIO_OFERTA', precioOferta: '6.90', vigente: true, productoNombre: 'Palta fuerte' });
    await http().put(ruta(PALTA)).set(titular).send({ tipo: 'PRECIO_OFERTA', precioOferta: '8.50' }).expect(400);
    await http().put(ruta(PALTA)).set(titular).send({ tipo: 'PRECIO_OFERTA' }).expect(400);
    await http().put(ruta(uid(999))).set(titular).send({ tipo: 'PRECIO_OFERTA', precioOferta: '1.00' }).expect(404);
    expect((await http().get(ruta(PALTA)).set(titular).expect(200)).body.precioOferta).toBe('6.90');
    await http().get(ruta(MANGO)).set(titular).expect(404); // sin promoción: 404 (no un cuerpo vacío)
    expect((await http().get('/api/v1/promociones').set(titular).expect(200)).body).toHaveLength(1);
    expect((await http().get('/api/v1/promociones').set(ajeno).expect(200)).body).toEqual([]);
    expect((await http().get('/api/v1/promociones').set(bearer(U.ADMIN)).expect(200)).body).toHaveLength(1);
  });

  it('el catálogo público muestra la oferta con su ahorro (precio de lista intacto)', async () => {
    const r = await http().get(`/api/v1/catalogo/productos/${PALTA}`).expect(200);
    expect(r.body).toMatchObject({ precio: '8.50', oferta: { tipo: 'PRECIO_OFERTA', precioOferta: '6.90', porcentajeAhorro: 19 } });
    // Un producto sin promoción no trae el campo.
    expect((await http().get(`/api/v1/catalogo/productos/${MANGO}`).expect(200)).body.oferta).toBeUndefined();
  });

  it('el cliente ve el precio de lista tachado y paga el de oferta', async () => {
    await http().delete('/api/v1/carrito').set(cliente).expect(200);
    const c = (await http().post('/api/v1/carrito/items').set(cliente).send({ productoId: PALTA, cantidad: 2 }).expect(201)).body;
    expect(c.puestos[0].items[0]).toMatchObject({ precioUnitario: '6.90', precioLista: '8.50', promocion: 'Oferta', subtotal: '13.80', esRegalo: false });
    expect(c.total).toBe('13.80');
  });

  it('regalo: al comprar 2 palta, 1 kg de mango gratis; aparece sin costo y no suma al total', async () => {
    await http().put(ruta(PALTA)).set(titular).send({ tipo: 'REGALO', compraMinima: 2, productoBeneficioId: MANGO, cantidadRegalo: 1 }).expect(200);
    expect((await http().get(`/api/v1/catalogo/productos/${PALTA}`).expect(200)).body.oferta).toMatchObject({ tipo: 'REGALO', compraMinima: 2, cantidadRegalo: 1, beneficio: { nombre: 'Mango' } });
    const c = (await http().get('/api/v1/carrito').set(cliente).expect(200)).body;
    const items = c.puestos.flatMap((p: { items: unknown[] }) => p.items) as { esRegalo: boolean; nombre: string; cantidad: number; subtotal: string; precioLista: string; promocion: string }[];
    expect(items.find((i) => i.esRegalo)).toMatchObject({ nombre: 'Mango', cantidad: 1, subtotal: '0.00', precioLista: '6.50', promocion: 'Regalo por tu compra de Palta fuerte' });
    expect(c.total).toBe('17.00'); // 2 × 8.50: sin oferta de precio y con el regalo gratis
  });

  it('el regalo y el descuento deben ser de su propio puesto y con cantidades válidas', async () => {
    await http().put(ruta(PALTA)).set(titular).send({ tipo: 'REGALO', compraMinima: 2, productoBeneficioId: PAPA, cantidadRegalo: 1 }).expect(400); // de otro puesto
    await http().put(ruta(PALTA)).set(titular).send({ tipo: 'REGALO', compraMinima: 2, productoBeneficioId: HUEVOS, cantidadRegalo: 1.5 }).expect(400); // huevos por unidades completas
    await http().put(ruta(HUEVOS)).set(titular).send({ tipo: 'REGALO', compraMinima: 1.5, productoBeneficioId: MANGO, cantidadRegalo: 1 }).expect(400);
  });

  it('descuento en otro producto: al comprar 3 palta, el mango lleva 20 %', async () => {
    await http().put(ruta(PALTA)).set(titular).send({ tipo: 'DESCUENTO_OTRO', compraMinima: 3, productoBeneficioId: MANGO, porcentajeDescuento: 20 }).expect(200);
    await http().delete('/api/v1/carrito').set(cliente).expect(200);
    await http().post('/api/v1/carrito/items').set(cliente).send({ productoId: PALTA, cantidad: 3 }).expect(201);
    const c = (await http().post('/api/v1/carrito/items').set(cliente).send({ productoId: MANGO, cantidad: 2 }).expect(201)).body;
    const mango = c.puestos.flatMap((p: { items: unknown[] }) => p.items).find((i: { productoId: string }) => i.productoId === MANGO);
    expect(mango).toMatchObject({ precioUnitario: '5.20', precioLista: '6.50', promocion: '20 % de descuento por tu compra de Palta fuerte', subtotal: '10.40' });
    expect(c.total).toBe('35.90'); // 3 × 8.50 + 2 × 5.20
    await http().put(ruta(PALTA)).set(titular).send({ tipo: 'DESCUENTO_OTRO', compraMinima: 3, productoBeneficioId: MANGO, porcentajeDescuento: 95 }).expect(400);
  });

  it('quitar la oferta deja el precio normal; quitar de nuevo: 404', async () => {
    await http().delete(ruta(PALTA)).set(titular).expect(200);
    await http().delete(ruta(PALTA)).set(titular).expect(404);
    expect((await http().get(`/api/v1/catalogo/productos/${PALTA}`).expect(200)).body.oferta).toBeUndefined();
    const c = (await http().get('/api/v1/carrito').set(cliente).expect(200)).body;
    expect(c.total).toBe('38.50'); // 3 × 8.50 + 2 × 6.50
    expect(c.puestos.flatMap((p: { items: { promocion: string | null }[] }) => p.items).every((i: { promocion: string | null }) => i.promocion === null)).toBe(true);
    await http().delete('/api/v1/carrito').set(cliente).expect(200);
  });
});
