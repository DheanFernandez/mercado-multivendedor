import { describe, expect, it } from 'vitest';
import { aplicarPromociones, porcentajeAhorro, precioConDescuento, type LineaCompra, type PromocionVigente } from './aplicar-promociones.js';

const PUESTO = 'puesto-a';
const PALTA = 'palta';
const MANGO = 'mango';
const linea = (productoId: string, cantidad: number, precio: number, unidadVenta = 'KILOGRAMO'): LineaCompra => ({ productoId, puestoId: PUESTO, cantidad, unidadVenta, precioListaCentimos: precio });
const base = { puestoId: PUESTO, vigenteHasta: null, precioOfertaCentimos: null, compraMinima: null, beneficio: null, cantidadRegalo: null, porcentajeDescuento: null };
const oferta = (precio: number): PromocionVigente => ({ ...base, id: 'p-oferta', productoId: PALTA, productoNombre: 'Palta fuerte', tipo: 'PRECIO_OFERTA', precioOfertaCentimos: precio });
const regalo = (min: number, cant: number, beneficioId = MANGO, unidad = 'KILOGRAMO'): PromocionVigente => ({
  ...base, id: 'p-regalo', productoId: PALTA, productoNombre: 'Palta fuerte', tipo: 'REGALO', compraMinima: min, cantidadRegalo: cant,
  beneficio: { productoId: beneficioId, nombre: 'Mango Kent', unidadVenta: unidad, presentacion: null, precioCentimos: 600 },
});
const descuento = (min: number, pct: number): PromocionVigente => ({
  ...base, id: 'p-desc', productoId: PALTA, productoNombre: 'Palta fuerte', tipo: 'DESCUENTO_OTRO', compraMinima: min, porcentajeDescuento: pct,
  beneficio: { productoId: MANGO, nombre: 'Mango Kent', unidadVenta: 'KILOGRAMO', presentacion: null, precioCentimos: 600 },
});

describe('precio de oferta', () => {
  it('reemplaza el precio de lista y conserva el original', () => {
    const r = aplicarPromociones([linea(PALTA, 2, 850)], [oferta(690)]);
    expect(r.lineas[0]).toMatchObject({ precioUnitarioCentimos: 690, precioListaCentimos: 850, promocion: 'Oferta' });
    expect(r.regalos).toEqual([]);
  });
  it('una oferta que no rebaja (igual o mayor que el precio actual) no se aplica', () => {
    for (const p of [850, 900]) expect(aplicarPromociones([linea(PALTA, 1, 850)], [oferta(p)]).lineas[0]).toMatchObject({ precioUnitarioCentimos: 850, precioListaCentimos: null, promocion: null });
  });
  it('ahorro en porcentaje', () => {
    expect(porcentajeAhorro(850, 690)).toBe(19);
    expect(porcentajeAhorro(1000, 750)).toBe(25);
  });
});

describe('regalo por compra', () => {
  it('al llegar a la compra mínima se entrega el regalo, con su precio de lista y su texto', () => {
    const r = aplicarPromociones([linea(PALTA, 2, 850)], [regalo(2, 1)]);
    expect(r.regalos).toEqual([expect.objectContaining({ productoId: MANGO, cantidad: 1, precioListaCentimos: 600, promocion: 'Regalo por tu compra de Palta fuerte' })]);
  });
  it('por cada múltiplo completo: 2x1 con 5 compradas da 2 regalos; con 1 no da ninguno', () => {
    expect(aplicarPromociones([linea(PALTA, 5, 850)], [regalo(2, 1)]).regalos[0]?.cantidad).toBe(2);
    expect(aplicarPromociones([linea(PALTA, 1, 850)], [regalo(2, 1)]).regalos).toEqual([]);
  });
  it('el mismo producto puede ser el regalo (lleva 2, el tercero gratis)', () => {
    const r = aplicarPromociones([linea(PALTA, 2, 850)], [regalo(2, 1, PALTA)]);
    expect(r.regalos[0]).toMatchObject({ productoId: PALTA, cantidad: 1 });
  });
  it('el regalo no supera lo disponible (se entrega menos, no falla)', () => {
    expect(aplicarPromociones([linea(PALTA, 6, 850)], [regalo(2, 1)], () => 2).regalos[0]?.cantidad).toBe(2);
    expect(aplicarPromociones([linea(PALTA, 6, 850)], [regalo(2, 1)], () => 0).regalos).toEqual([]);
    // Si además se compra ese producto, lo comprado se descuenta de lo disponible.
    expect(aplicarPromociones([linea(PALTA, 4, 850), linea(MANGO, 1.5, 600)], [regalo(2, 1)], () => 2.5).regalos[0]?.cantidad).toBe(1);
  });
  it('un regalo por unidades enteras nunca es fraccionario; por kilo admite decimales', () => {
    expect(aplicarPromociones([linea(PALTA, 2, 850)], [regalo(2, 1.5, MANGO, 'UNIDAD')], () => 10).regalos[0]?.cantidad).toBe(1);
    expect(aplicarPromociones([linea(PALTA, 2, 850)], [regalo(2, 0.25)], () => 10).regalos[0]?.cantidad).toBe(0.25);
  });
});

describe('descuento en otro producto', () => {
  it('rebaja el otro producto si está en el carrito y se llega a la compra mínima', () => {
    const r = aplicarPromociones([linea(PALTA, 3, 850), linea(MANGO, 2, 600)], [descuento(3, 20)]);
    expect(r.lineas.find((l) => l.productoId === MANGO)).toMatchObject({ precioUnitarioCentimos: 480, precioListaCentimos: 600, promocion: '20 % de descuento por tu compra de Palta fuerte' });
    expect(r.lineas.find((l) => l.productoId === PALTA)).toMatchObject({ precioListaCentimos: null });
  });
  it('sin llegar a la mínima, o sin el otro producto en el carrito, no hay descuento', () => {
    expect(aplicarPromociones([linea(PALTA, 2, 850), linea(MANGO, 2, 600)], [descuento(3, 20)]).lineas[1]).toMatchObject({ precioUnitarioCentimos: 600, promocion: null });
    expect(aplicarPromociones([linea(PALTA, 3, 850)], [descuento(3, 20)]).lineas).toHaveLength(1);
  });
  it('redondea al céntimo (mitad hacia arriba)', () => {
    expect(precioConDescuento(850, 20)).toBe(680);
    expect(precioConDescuento(333, 10)).toBe(300); // 299.7
    expect(precioConDescuento(105, 50)).toBe(53); // 52.5 → 53
  });
  it('cuando hay oferta propia y descuento, gana el precio más bajo', () => {
    const propia: PromocionVigente = { ...oferta(500), id: 'p-mango', productoId: MANGO, productoNombre: 'Mango Kent' };
    const r = aplicarPromociones([linea(PALTA, 3, 850), linea(MANGO, 1, 600)], [propia, descuento(3, 20)]);
    expect(r.lineas[1]).toMatchObject({ precioUnitarioCentimos: 480, promocion: expect.stringContaining('descuento') });
    const r2 = aplicarPromociones([linea(PALTA, 3, 850), linea(MANGO, 1, 600)], [{ ...propia, precioOfertaCentimos: 400 }, descuento(3, 20)]);
    expect(r2.lineas[1]).toMatchObject({ precioUnitarioCentimos: 400, promocion: 'Oferta' });
  });
});
