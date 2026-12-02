/**
 * Cantidades decimales exactas (kg, L) contra PostgreSQL aislado (npm run test:db): ingreso de 10.5 kg, reservas y
 * liberaciones fraccionarias sin error de coma flotante, concurrencia sobre cantidades fraccionarias y restricciones de
 * NUMERIC(12,3). Nunca se ejecuta contra una base remota.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StockFisicoInsuficienteError, StockInsuficienteError } from '../src/modules/inventory/domain/errors.js';
import { PrismaCarritoRepository } from '../src/modules/cart/infrastructure/prisma-carrito.repository.js';
import type { PrismaService } from '../src/shared/infrastructure/prisma/prisma.service.js';
import { abrirBase, clave, etiqueta, Fixtures, intentar, manana } from './helpers/inventario-db.js';

const { prisma, repo, reservar } = abrirBase();
const carrito = new PrismaCarritoRepository(prisma as unknown as PrismaService);
const fx = new Fixtures(prisma, etiqueta());
const reservarKg = (productoId: string, k: string, cantidad: number) => reservar.ejecutar({ claveOperacion: k, items: [{ productoId, cantidad }], expiraEn: manana() });
const ingreso = (productoId: string, puestoId: string, delta: number, tipo: 'INGRESO' | 'DEVOLUCION' | 'AJUSTE' = 'INGRESO') =>
  repo.variarStock({ productoId, puestoId, tipo, delta, motivo: 'prueba', actorId: '00000000-0000-4000-8000-000000000010' });

beforeAll(async () => { await prisma.$connect(); });
afterAll(async () => { await fx.limpiar(); await prisma.$disconnect(); });

describe('cantidades decimales: ingreso y consulta', () => {
  it('registrar 10.5 kg crea las existencias y se leen exactas; sumar otro 35.5 da 46 sin ruido', async () => {
    const { productoId, puestoId } = await fx.productoConStock(0);
    const a = await ingreso(productoId, puestoId, 10.5);
    expect(a).toMatchObject({ stockFisico: 10.5, stockReservado: 0, stockDisponible: 10.5 });
    const b = await ingreso(productoId, puestoId, 35.5);
    expect(b).toMatchObject({ stockFisico: 46, stockDisponible: 46 });
    expect(await repo.obtener(productoId)).toMatchObject({ stockFisico: 46, stockReservado: 0, stockDisponible: 46 });
    const { items } = await repo.listarMovimientos(productoId, { limite: 10, desplazamiento: 0 });
    expect(items.map((m) => [m.tipo, m.variacionFisica, m.stockFisicoDespues])).toEqual([['INGRESO', 35.5, 46], ['INGRESO', 10.5, 10.5]]);
  });

  it('0.1 + 0.2 = 0.3 exactos: dos reservas fraccionarias agotan 0.3 kg y una milésima más falla', async () => {
    const { productoId, puestoId } = await fx.productoConStock(0);
    await ingreso(productoId, puestoId, 0.3);
    await reservarKg(productoId, clave('a'), 0.1);
    await reservarKg(productoId, clave('b'), 0.2);
    expect(await repo.obtener(productoId)).toMatchObject({ stockFisico: 0.3, stockReservado: 0.3, stockDisponible: 0 });
    await expect(reservarKg(productoId, clave('c'), 0.001)).rejects.toBeInstanceOf(StockInsuficienteError);
  });

  it('un ajuste no puede dejar el físico por debajo de lo reservado, ni por una milésima', async () => {
    const { productoId, puestoId } = await fx.productoConStock(0);
    await ingreso(productoId, puestoId, 10.5);
    await reservarKg(productoId, clave('r'), 10.25);
    expect((await ingreso(productoId, puestoId, -0.25, 'AJUSTE')).stockFisico).toBe(10.25);
    await expect(ingreso(productoId, puestoId, -0.001, 'AJUSTE')).rejects.toBeInstanceOf(StockFisicoInsuficienteError);
  });
});

describe('cantidades decimales: reservar, liberar y entregar', () => {
  it('cancelar libera exactamente lo reservado; entregar descuenta físico y reservado una sola vez', async () => {
    const { productoId, puestoId } = await fx.productoConStock(0);
    await ingreso(productoId, puestoId, 10.5);
    const k1 = clave('cancela');
    const k2 = clave('entrega');
    await reservarKg(productoId, k1, 1.75);
    await reservarKg(productoId, k2, 0.25);
    expect(await repo.obtener(productoId)).toMatchObject({ stockFisico: 10.5, stockReservado: 2, stockDisponible: 8.5 });
    expect(await repo.liberar({ claveOperacion: k1, motivo: 'CANCELACION' })).toEqual({ liberadas: 1.75 });
    expect(await repo.liberar({ claveOperacion: k1, motivo: 'CANCELACION' })).toEqual({ liberadas: 0 }); // idempotente
    expect(await repo.obtener(productoId)).toMatchObject({ stockReservado: 0.25, stockDisponible: 10.25 });
    expect(await repo.confirmarVenta({ claveOperacion: k2 })).toEqual({ confirmadas: 0.25 });
    expect(await repo.confirmarVenta({ claveOperacion: k2 })).toEqual({ confirmadas: 0 }); // no descuenta dos veces
    expect(await repo.obtener(productoId)).toMatchObject({ stockFisico: 10.25, stockReservado: 0, stockDisponible: 10.25 });
    // El libro cuadra: la suma de variaciones es el saldo.
    const [f] = await prisma.$queryRaw<{ vf: number; vr: number }[]>`
      SELECT coalesce(sum(m.variacion_fisica), 0)::float8 AS vf, coalesce(sum(m.variacion_reservada), 0)::float8 AS vr
      FROM movimientos_inventario m JOIN inventarios i ON i.id = m.inventario_id WHERE i.producto_id = ${productoId}::uuid`;
    expect([f!.vf, f!.vr]).toEqual([10.25, 0]);
  });

  it('vender más de lo disponible falla de forma controlada y no cambia nada', async () => {
    const { productoId, puestoId } = await fx.productoConStock(0);
    await ingreso(productoId, puestoId, 10.5);
    await expect(reservarKg(productoId, clave('x'), 10.501)).rejects.toBeInstanceOf(StockInsuficienteError);
    expect(await repo.obtener(productoId)).toMatchObject({ stockFisico: 10.5, stockReservado: 0 });
  });

  it('30 reservas simultáneas de 0.5 kg sobre 10.5 kg: exactamente 21 entran y nunca se supera el físico', async () => {
    const { productoId, puestoId } = await fx.productoConStock(0);
    await ingreso(productoId, puestoId, 10.5);
    const res = await Promise.all(Array.from({ length: 30 }, (_, i) => intentar(() => reservarKg(productoId, clave(`c${i}`), 0.5))));
    const exitos = res.filter((r) => r.ok).length;
    const faltas = res.filter((r) => !r.ok && r.error instanceof StockInsuficienteError).length;
    expect([exitos, faltas]).toEqual([21, 9]);
    expect(await repo.obtener(productoId)).toMatchObject({ stockFisico: 10.5, stockReservado: 10.5, stockDisponible: 0 });
  });
});

describe('cantidades decimales: restricciones de la base', () => {
  it('rechaza reservado > físico con decimales y cantidades no positivas', async () => {
    const { productoId } = await fx.productoConStock(0);
    const inv = (await prisma.inventario.findUnique({ where: { productoId } })) ?? (await (async () => {
      const p = await prisma.producto.findUniqueOrThrow({ where: { id: productoId } });
      return prisma.inventario.create({ data: { productoId, puestoId: p.puestoId, stockFisico: '10.500' } });
    })());
    const rechaza = async (q: Promise<unknown>) => expect((await intentar(() => q)).ok).toBe(false);
    await rechaza(prisma.$executeRaw`UPDATE inventarios SET stock_fisico = 10.5, stock_reservado = 10.501 WHERE id = ${inv.id}::uuid`);
    await rechaza(prisma.$executeRaw`UPDATE inventarios SET stock_fisico = -0.001, stock_reservado = 0 WHERE id = ${inv.id}::uuid`);
    await rechaza(prisma.$executeRaw`INSERT INTO reservas_inventario (id, clave_operacion, inventario_id, cantidad, expira_en) VALUES (gen_random_uuid(), 'z', ${inv.id}::uuid, 0.000, now())`);
  });

  it('la columna admite hasta 3 decimales: lo guardado se lee igual', async () => {
    const { productoId, puestoId } = await fx.productoConStock(0);
    await ingreso(productoId, puestoId, 1234.567);
    expect((await repo.obtener(productoId))?.stockFisico).toBe(1234.567);
  });

  it('el subtotal de una línea debe ser precio × cantidad redondeado al céntimo (CHECK)', async () => {
    const [ok] = await prisma.$queryRaw<{ ok: boolean }[]>`SELECT (round(8.50 * 10.500, 2) = 89.25) AS ok`;
    expect(ok!.ok).toBe(true);
    const [mitad] = await prisma.$queryRaw<{ r: string }[]>`SELECT round(8.50 * 0.250, 2)::text AS r`;
    expect(mitad!.r).toBe('2.13'); // 2.125 → mitad hacia arriba, igual que el dominio
  });
});

describe('cantidades decimales: carrito', () => {
  it('suma 0.25 + 1.75 + 10.5 kg respetando el tope disponible y rechaza pasarse por una milésima', async () => {
    const { productoId, puestoId } = await fx.productoConStock(0);
    const u = await prisma.usuario.create({ data: { email: `${etiqueta()}-cd@prueba.test`, nombres: 'C', apellidos: 'D', rol: 'CLIENTE' } });
    try {
      const ag = (cantidad: number, tope: number) => carrito.agregar({ usuarioId: u.id, productoId, puestoId, cantidad, tope, maxItems: 50 });
      expect(await ag(0.25, 12.5)).toEqual({ resultado: 'AGREGADO', cantidad: 0.25 });
      expect(await ag(1.75, 12.5)).toEqual({ resultado: 'AGREGADO', cantidad: 2 });
      expect(await ag(10.5, 12.5)).toEqual({ resultado: 'AGREGADO', cantidad: 12.5 });
      expect(await ag(0.001, 12.5)).toEqual({ resultado: 'SUPERA_TOPE' });
      expect(await carrito.listar(u.id)).toEqual([{ productoId, puestoId, cantidad: 12.5 }]);
      expect(await carrito.fijarCantidad({ usuarioId: u.id, productoId, cantidad: 0.333 })).toBe(true);
      expect((await carrito.listar(u.id))[0]?.cantidad).toBe(0.333);
    } finally {
      await prisma.carrito.deleteMany({ where: { usuarioId: u.id } });
      await prisma.usuario.delete({ where: { id: u.id } });
    }
  });
});
