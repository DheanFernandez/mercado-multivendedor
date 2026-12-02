/**
 * Promociones en el pedido contra PostgreSQL: las líneas guardan el precio de lista, la promoción aplicada y los regalos (precio 0),
 * un producto puede estar comprado Y regalado en el mismo pedido, y las restricciones de la base lo exigen. Reutiliza el esquema
 * desechable de `pedidos-repositorio.db-spec.ts`. (Cabecera original: T012 · `PrismaPedidoRepository` contra PostgreSQL.)
 *
 * Se ejecuta en un ESQUEMA DESECHABLE de la base aislada (helpers/esquema-desechable.ts): las líneas y el historial son
 * inmutables y las claves foráneas RESTRICT, de modo que las filas no se borran; se elimina el esquema completo al final.
 *
 * Alcance: el repositorio (y, para la concurrencia sobre el carrito, el repositorio REAL del carrito de T003). El caso de
 * uso completo `CrearPedido` con PostgreSQL necesita los adaptadores de T013 y el cableado de T014; sus pruebas de
 * integridad y atomicidad son T016 y las de concurrencia T017.
 */
import { randomInt } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaCarritoRepository } from '../src/modules/cart/infrastructure/prisma-carrito.repository.js';
import { ClaveIdempotenciaEnUsoError, CodigoPedidoNoGenerableError } from '../src/modules/orders/application/ports/pedido.repository.js';
import { generarCodigoPedido } from '../src/modules/orders/domain/codigo-pedido.js';
import { ReconstitucionInvalidaError } from '../src/modules/orders/domain/errors.js';
import { huellaCarrito } from '../src/modules/orders/domain/huella-carrito.js';
import { Pedido, type LineaNueva } from '../src/modules/orders/domain/pedido.entity.js';
import { PrismaPedidoRepository } from '../src/modules/orders/infrastructure/prisma-pedido.repository.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { UnidadDeTrabajoRequeridaError } from '../src/shared/domain/unidad-de-trabajo.error.js';
import type { PrismaService } from '../src/shared/infrastructure/prisma/prisma.service.js';
import { unidadDeTrabajo } from '../src/shared/infrastructure/prisma/unidad-de-trabajo.js';
import { DatosCarrito } from './helpers/carrito-db.js';
import { crearEsquemaDesechable, type EsquemaDesechable } from './helpers/esquema-desechable.js';
import { etiqueta, Fixtures } from './helpers/inventario-db.js';

let E: EsquemaDesechable;
let cliente: PrismaClient; // con resguardo, como PrismaService
let obs: PrismaClient; // otra conexión, sin resguardo
let datos: DatosCarrito;
const tag = etiqueta();

const azar = { generar: () => generarCodigoPedido((m) => randomInt(m)) };
/** Generador que devuelve primero los códigos dados y luego aleatorios; cuenta las llamadas. */
const generadorCon = (primeros: string[]) => {
  const g = { llamadas: 0, generar: () => { g.llamadas++; return primeros.shift() ?? azar.generar(); } };
  return g;
};
const repoCon = (c: PrismaClient, generador: { generar(): string } = azar) => new PrismaPedidoRepository(c as unknown as PrismaService, generador);
const uow = <T>(c: PrismaClient, trabajo: () => Promise<T>) => unidadDeTrabajo(c, trabajo);
const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

type Prod = { productoId: string; puestoId: string; codigo: string; nombre: string };
const BASE = new Date('2026-11-06T10:00:00.000Z');

async function producto(): Promise<Prod> {
  const p = await datos.producto(true);
  const pu = await obs.puesto.findUniqueOrThrow({ where: { id: p.puestoId } });
  return { ...p, codigo: pu.codigo, nombre: pu.nombre };
}
const linea = (p: Prod, cantidad: number, precio: number, extra: Partial<LineaNueva> = {}): LineaNueva => ({
  productoId: p.productoId, puesto: { id: p.puestoId, codigo: p.codigo, nombre: p.nombre }, nombre: `Nombre ${p.productoId.slice(-4)}`,
  unidadVenta: 'KILOGRAMO', presentacion: null, cantidad, precioUnitarioCentimos: precio, ...extra,
});
function nuevoPedido(clienteId: string, clave: string, lineas: LineaNueva[], creadoEn = BASE) {
  return Pedido.crear({
    id: crypto.randomUUID(), clienteId, claveIdempotencia: clave, carritoId: crypto.randomUUID(), huellaCarrito: huellaCarrito(lineas.filter((l) => !l.esRegalo).filter((l, i, a) => a.findIndex((x) => x.productoId === l.productoId) === i)),
    lineas, reservaVenceEn: new Date(creadoEn.getTime() + 30 * 60_000), creadoEn, generarId: () => crypto.randomUUID(),
  });
}
/** Inserta raíz y detalle en UNA unidad (lo que hará CrearPedido en los pasos e). */
const persistir = (repo: PrismaPedidoRepository, c: PrismaClient, p: Pedido) =>
  uow(c, async () => { const conCodigo = await repo.insertar(p); await repo.guardarDetalle(conCodigo); return conCodigo; });
const contarPedidos = async (clienteId: string) => obs.pedido.count({ where: { clienteId } });

let P: Prod[] = [];
beforeAll(async () => {
  E = await crearEsquemaDesechable('t012');
  cliente = E.cliente(10);
  obs = E.observador;
  datos = new DatosCarrito(obs, new Fixtures(obs, tag), tag);
  P = [await producto(), await producto(), await producto()];
});
afterAll(async () => { await E?.eliminar(); });

describe('promociones en el pedido', () => {
  it('guarda y lee igual una compra con oferta, el mismo producto comprado y regalado (lleva 2, el tercero gratis)', async () => {
    const c = await datos.cliente();
    const repo = repoCon(cliente);
    const p = nuevoPedido(c, 'promo-1', [
      linea(P[0]!, 2, 690, { precioListaCentimos: 850, promocion: 'Oferta' }), // 2 kg a S/ 6.90 (lista 8.50)
      linea(P[0]!, 1, 0, { esRegalo: true, precioListaCentimos: 850, promocion: 'Regalo por tu compra de Palta fuerte' }), // el 3.º, gratis
    ]);
    expect(p.totalCentimos).toBe(1380);
    const guardado = await persistir(repo, cliente, p);
    const leido = await repo.buscarPorId(c, guardado.id);
    expect(leido).toEqual(guardado);
    const lineas = leido!.subpedidos.flatMap((s) => s.lineas);
    expect(lineas.filter((l) => l.esRegalo).map((l) => [l.cantidad, l.precioUnitarioCentimos, l.subtotalCentimos, l.precioListaCentimos])).toEqual([[1, 0, 0, 850]]);
    expect(lineas.find((l) => !l.esRegalo)).toMatchObject({ precioUnitarioCentimos: 690, precioListaCentimos: 850, promocion: 'Oferta', subtotalCentimos: 1380 });
    expect(leido!.totalCentimos).toBe(1380); // los regalos no suman
  });

  it('un pedido sin promoción sigue igual (precio de lista nulo, sin promoción ni regalo)', async () => {
    const c = await datos.cliente();
    const repo = repoCon(cliente);
    const guardado = await persistir(repo, cliente, nuevoPedido(c, 'promo-2', [linea(P[2]!, 3, 650)]));
    expect(guardado.subpedidos[0]!.lineas[0]).toMatchObject({ precioListaCentimos: null, promocion: null, esRegalo: false });
    expect(await repo.buscarPorId(c, guardado.id)).toEqual(guardado);
  });

  it('el dominio rechaza lo incoherente: regalo con precio, regalo sin promoción, oferta que no rebaja, producto repetido del mismo modo', () => {
    const c = crypto.randomUUID();
    expect(() => nuevoPedido(c, 'x1', [linea(P[0]!, 1, 100), linea(P[1]!, 1, 50, { esRegalo: true, precioListaCentimos: 100, promocion: 'R' })])).toThrow(/regalo no tiene costo/);
    expect(() => nuevoPedido(c, 'x2', [linea(P[0]!, 1, 100), linea(P[1]!, 1, 0, { esRegalo: true })])).toThrow(/indicar la promoción/);
    expect(() => nuevoPedido(c, 'x3', [linea(P[0]!, 1, 100, { precioListaCentimos: 100, promocion: 'Oferta' })])).toThrow(/rebajar el precio de lista/);
    expect(() => nuevoPedido(c, 'x4', [linea(P[0]!, 1, 100), linea(P[0]!, 1, 100)])).toThrow(/no puede repetirse/);
    expect(() => nuevoPedido(c, 'x5', [linea(P[0]!, 1, 100), linea(P[1]!, 1, 0, { esRegalo: true, promocion: 'R' }), linea(P[1]!, 1, 0, { esRegalo: true, promocion: 'R' })])).toThrow(/no puede repetirse/);
  });

  it('la base lo exige también: un regalo cuesta 0 y una compra, más que 0; no se repite (subpedido, producto, regalo)', async () => {
    const c = await datos.cliente();
    const repo = repoCon(cliente);
    const g = await persistir(repo, cliente, nuevoPedido(c, 'promo-3', [linea(P[0]!, 2, 100), linea(P[0]!, 1, 0, { esRegalo: true, precioListaCentimos: 100, promocion: 'R' })]));
    const sub = g.subpedidos[0]!;
    const base = sub.lineas.find((l) => !l.esRegalo)!;
    const intento = (sql: string) => obs.$executeRawUnsafe(sql).then(() => true, () => false);
    const insertar = (id: string, producto: string, precio: string, regalo: boolean) =>
      `INSERT INTO lineas_pedido (id, subpedido_id, puesto_id, producto_id, nombre_producto, unidad_venta, cantidad, precio_unitario, subtotal, es_regalo)
       VALUES ('${id}', '${sub.id}', '${sub.puestoId}', '${producto}', 'x', 'KILOGRAMO', 1, ${precio}, ${precio}, ${regalo})`;
    expect(await intento(insertar(crypto.randomUUID(), P[1]!.productoId, '0', false))).toBe(false); // compra gratis
    expect(await intento(insertar(crypto.randomUUID(), P[1]!.productoId, '5', true))).toBe(false); // regalo con costo
    expect(await intento(insertar(crypto.randomUUID(), base.productoId, '1', false))).toBe(false); // compra repetida
    expect(await intento(insertar(crypto.randomUUID(), base.productoId, '0', true))).toBe(false); // regalo repetido
  });
});
