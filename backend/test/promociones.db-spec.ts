/**
 * Promociones contra PostgreSQL aislado (npm run test:db): restricciones del modelo (cada tipo exige sus datos, el beneficio es del
 * mismo puesto, una promoción por producto) y el repositorio real (guardar, reemplazar, vigentes, vencidas). Nunca contra una base remota.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaPromocionRepository } from '../src/modules/promotions/infrastructure/prisma-promocion.repository.js';
import type { PrismaService } from '../src/shared/infrastructure/prisma/prisma.service.js';
import { abrirBase, etiqueta, Fixtures, intentar } from './helpers/inventario-db.js';

const { prisma } = abrirBase();
const repo = new PrismaPromocionRepository(prisma as unknown as PrismaService);
const fx = new Fixtures(prisma, etiqueta());
const AHORA = new Date();
const manana = new Date(AHORA.getTime() + 86_400_000);
const ayer = new Date(AHORA.getTime() - 86_400_000);

let puestoId: string;
let otroPuestoId: string;
let palta: string;
let mango: string;
let ajeno: string;

beforeAll(async () => {
  await prisma.$connect();
  puestoId = (await fx.puesto()).puestoId;
  otroPuestoId = (await fx.puesto()).puestoId;
  palta = await fx.producto(puestoId, 10);
  mango = await fx.producto(puestoId, 10);
  ajeno = await fx.producto(otroPuestoId, 10);
  for (const id of [palta, mango, ajeno]) await prisma.producto.update({ where: { id }, data: { estado: 'PUBLICADO' } });
});
afterAll(async () => {
  await prisma.promocion.deleteMany({ where: { puestoId: { in: [puestoId, otroPuestoId] } } });
  await fx.limpiar();
  await prisma.$disconnect();
});

const vacia = { precioOfertaCentimos: null, compraMinima: null, productoBeneficioId: null, cantidadRegalo: null, porcentajeDescuento: null, vigenteHasta: null };

describe('restricciones del modelo', () => {
  const insertar = (sql: string) => prisma.$executeRawUnsafe(sql);
  const base = (p: string, b = 'NULL') => `INSERT INTO promociones (id, producto_id, puesto_id, tipo, precio_oferta, compra_minima, producto_beneficio_id, cantidad_regalo, porcentaje_descuento) VALUES (gen_random_uuid(), '${p}', '${puestoId}'`;

  it('cada tipo exige sus datos y solo los suyos', async () => {
    const malas = [
      `${base(palta)}, 'PRECIO_OFERTA', NULL, NULL, NULL, NULL, NULL)`, // sin precio
      `${base(palta)}, 'PRECIO_OFERTA', 0, NULL, NULL, NULL, NULL)`,
      `${base(palta)}, 'PRECIO_OFERTA', 5, 2, NULL, NULL, NULL)`, // con datos de otro tipo
      `${base(palta)}, 'REGALO', NULL, 2, NULL, 1, NULL)`, // sin producto regalado
      `${base(palta)}, 'REGALO', NULL, 0, '${mango}', 1, NULL)`,
      `${base(palta)}, 'REGALO', NULL, 2, '${mango}', 0, NULL)`,
      `${base(palta)}, 'DESCUENTO_OTRO', NULL, 2, '${mango}', NULL, 0)`,
      `${base(palta)}, 'DESCUENTO_OTRO', NULL, 2, '${mango}', NULL, 91)`,
      `${base(palta)}, 'DESCUENTO_OTRO', NULL, 2, '${palta}', NULL, 20)`, // el descuento no puede ser en el mismo producto
    ];
    for (const q of malas) expect((await intentar(() => insertar(q))).ok, q).toBe(false);
    expect(await prisma.promocion.count({ where: { puestoId } })).toBe(0);
  });

  it('el producto beneficiado debe ser del MISMO puesto (clave compuesta)', async () => {
    expect((await intentar(() => insertar(`${base(palta)}, 'REGALO', NULL, 2, '${ajeno}', 1, NULL)`))).ok).toBe(false);
  });

  it('una sola promoción por producto', async () => {
    await insertar(`${base(palta)}, 'PRECIO_OFERTA', 5, NULL, NULL, NULL, NULL)`);
    expect((await intentar(() => insertar(`${base(palta)}, 'PRECIO_OFERTA', 4, NULL, NULL, NULL, NULL)`))).ok).toBe(false);
    await prisma.promocion.deleteMany({ where: { productoId: palta } });
  });
});

describe('repositorio', () => {
  it('guarda, lee y reemplaza (cambiar de tipo no deja datos del tipo anterior)', async () => {
    await repo.guardar({ productoId: palta, puestoId, datos: { ...vacia, tipo: 'PRECIO_OFERTA', precioOfertaCentimos: 690 } });
    expect(await repo.obtener(palta)).toMatchObject({ tipo: 'PRECIO_OFERTA', precioOfertaCentimos: 690, compraMinima: null, productoBeneficio: null });
    await repo.guardar({ productoId: palta, puestoId, datos: { ...vacia, tipo: 'REGALO', compraMinima: 2.5, productoBeneficioId: mango, cantidadRegalo: 0.25 } });
    const r = await repo.obtener(palta);
    expect(r).toMatchObject({ tipo: 'REGALO', precioOfertaCentimos: null, compraMinima: 2.5, cantidadRegalo: 0.25, productoBeneficio: { id: mango } });
    expect(await prisma.promocion.count({ where: { productoId: palta } })).toBe(1);
  });

  it('vigentes: incluye las activas sin vencer con los datos del producto beneficiado; omite las vencidas', async () => {
    await repo.guardar({ productoId: palta, puestoId, datos: { ...vacia, tipo: 'DESCUENTO_OTRO', compraMinima: 3, productoBeneficioId: mango, porcentajeDescuento: 20, vigenteHasta: manana } });
    const [v] = await repo.vigentes([palta, mango], AHORA);
    expect(v).toMatchObject({ productoId: palta, tipo: 'DESCUENTO_OTRO', porcentajeDescuento: 20, compraMinima: 3, beneficio: { productoId: mango, unidadVenta: 'UNIDAD' } });
    expect(v!.beneficio!.precioCentimos).toBe(500);
    await prisma.promocion.update({ where: { productoId: palta }, data: { vigenteHasta: ayer } });
    expect(await repo.vigentes([palta], AHORA)).toEqual([]);
    await prisma.promocion.update({ where: { productoId: palta }, data: { vigenteHasta: null, activa: false } });
    expect(await repo.vigentes([palta], AHORA)).toEqual([]);
  });

  it('un regalo cuyo producto ya no está publicado no se ofrece', async () => {
    await repo.guardar({ productoId: palta, puestoId, datos: { ...vacia, tipo: 'REGALO', compraMinima: 1, productoBeneficioId: mango, cantidadRegalo: 1 } });
    expect(await repo.vigentes([palta], AHORA)).toHaveLength(1);
    await prisma.producto.update({ where: { id: mango }, data: { estado: 'DESACTIVADO' } });
    expect(await repo.vigentes([palta], AHORA)).toEqual([]);
    await prisma.producto.update({ where: { id: mango }, data: { estado: 'PUBLICADO' } });
  });

  it('listar por puestos solo trae las de esos puestos; quitar informa si existía', async () => {
    await repo.guardar({ productoId: ajeno, puestoId: otroPuestoId, datos: { ...vacia, tipo: 'PRECIO_OFERTA', precioOfertaCentimos: 100 } });
    expect((await repo.listarDePuestos([puestoId])).map((p) => p.productoId)).toEqual([palta]);
    expect((await repo.listarDePuestos([otroPuestoId])).map((p) => p.productoId)).toEqual([ajeno]);
    expect(await repo.quitar(ajeno)).toBe(true);
    expect(await repo.quitar(ajeno)).toBe(false);
  });

  it('al borrar el producto beneficiado la promoción desaparece (no queda un regalo huérfano)', async () => {
    const otro = await fx.producto(puestoId, 1);
    await prisma.promocion.deleteMany({ where: { productoId: palta } });
    await repo.guardar({ productoId: palta, puestoId, datos: { ...vacia, tipo: 'REGALO', compraMinima: 1, productoBeneficioId: otro, cantidadRegalo: 1 } });
    await prisma.inventario.deleteMany({ where: { productoId: otro } });
    await prisma.producto.delete({ where: { id: otro } });
    expect(await repo.obtener(palta)).toBeNull();
  });
});
