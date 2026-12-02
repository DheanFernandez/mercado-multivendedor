import { describe, expect, it } from 'vitest';
import { ErrorDeValidacion } from '../../../shared/domain/errors.js';
import { StockFisicoInsuficienteError, StockInsuficienteError } from './errors.js';
import { cantidadPositiva } from '../../../shared/domain/cantidad.js';
import { MAX_CANTIDAD, Stock } from './stock.js';

describe('Stock (RF14, RF15)', () => {
  it('distingue físico, reservado y disponible', () => {
    const s = Stock.de(10, 4);
    expect([s.fisico, s.reservado, s.disponible]).toEqual([10, 4, 6]);
  });

  it('reserva exactamente el disponible y no más (stock suficiente / insuficiente)', () => {
    const s = Stock.de(5, 2);
    expect(s.reservar(3).disponible).toBe(0);
    expect(() => s.reservar(4)).toThrow(StockInsuficienteError);
  });

  it('con el último stock, solo una reserva cabe', () => {
    const uno = Stock.de(1, 0).reservar(1);
    expect(() => uno.reservar(1)).toThrow(StockInsuficienteError);
  });

  it('liberar devuelve unidades; vender baja físico y reservado a la vez (sin descontar dos veces)', () => {
    const r = Stock.de(10, 6);
    expect(r.liberar(6)).toMatchObject({ fisico: 10, reservado: 0 });
    const v = r.vender(4);
    expect([v.fisico, v.reservado, v.disponible]).toEqual([6, 2, 4]);
  });

  it('no permite stock negativo ni liberar/vender más de lo reservado', () => {
    expect(() => Stock.de(5, 2).liberar(3)).toThrow(/Invariante/);
    expect(() => Stock.de(5, 2).vender(3)).toThrow(/Invariante/);
    expect(() => Stock.de(2, 0).variarFisico(-3)).toThrow(StockFisicoInsuficienteError);
  });

  it('un ajuste no puede dejar el físico por debajo de lo reservado', () => {
    const s = Stock.de(10, 7);
    expect(s.variarFisico(-3).fisico).toBe(7);
    expect(() => s.variarFisico(-4)).toThrow(StockFisicoInsuficienteError);
  });

  it('rechaza estados que violan 0 ≤ reservado ≤ físico', () => {
    expect(() => Stock.de(1, 2)).toThrow();
    expect(() => Stock.de(1, -1)).toThrow();
    expect(() => Stock.de(1.0005, 0)).toThrow(); // más de 3 decimales no es una cantidad exacta
  });
});

describe('Stock con cantidades decimales (kg)', () => {
  it('Palta fuerte: 40 kg en el puesto, 4.5 reservados, 35.5 disponibles', () => {
    const s = Stock.de(40, 4.5);
    expect([s.fisico, s.reservado, s.disponible]).toEqual([40, 4.5, 35.5]);
  });
  it('registrar 10.5 kg de ingreso suma exactamente', () => {
    expect(Stock.de(35.5, 0).variarFisico(10.5).fisico).toBe(46);
    expect(Stock.vacio().variarFisico(10.5)).toMatchObject({ fisico: 10.5, disponible: 10.5 });
  });
  it('reserva, libera y vende fracciones sin error de coma flotante', () => {
    let s = Stock.de(0.3, 0);
    s = s.reservar(0.1).reservar(0.2); // 0.1 + 0.2 ≠ 0.3 en coma flotante
    expect([s.reservado, s.disponible]).toEqual([0.3, 0]);
    expect(() => s.reservar(0.001)).toThrow(StockInsuficienteError);
    expect(s.liberar(0.2)).toMatchObject({ reservado: 0.1, disponible: 0.2 });
    expect(s.vender(0.3)).toMatchObject({ fisico: 0, reservado: 0 });
  });
  it('no deja el físico por debajo de lo reservado ni por una milésima', () => {
    const s = Stock.de(10.5, 10.25);
    expect(s.variarFisico(-0.25).fisico).toBe(10.25);
    expect(() => s.variarFisico(-0.251)).toThrow(StockFisicoInsuficienteError);
  });
});

describe('cantidadPositiva (reservas internas, sin unidad)', () => {
  it('acepta positivos con hasta 3 decimales', () => {
    expect(cantidadPositiva(3)).toBe(3);
    expect(cantidadPositiva(10.5)).toBe(10.5);
    expect(cantidadPositiva(0.25)).toBe(0.25);
  });
  it.each([0, -1, 1.0001, '1', true, null, undefined, NaN, MAX_CANTIDAD + 1])('rechaza %s', (v) => {
    expect(() => cantidadPositiva(v)).toThrow(ErrorDeValidacion);
  });
});
