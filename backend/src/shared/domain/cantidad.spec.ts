import { describe, expect, it } from 'vitest';
import {
  aMilis,
  cantidadDesdeColumna,
  cantidadParaUnidad,
  deMilis,
  esFraccionable,
  milisDesdeColumna,
  restar,
  subtotalCentimos,
  sumar,
  textoCanonico,
} from './cantidad.js';

describe('cantidades decimales exactas', () => {
  it('convierte a milésimas sin error de coma flotante', () => {
    expect(aMilis(10.5)).toBe(10_500);
    expect(aMilis('0.25')).toBe(250);
    expect(aMilis(1.75)).toBe(1_750);
    expect(aMilis(-3)).toBe(-3_000);
    expect(aMilis(0.001)).toBe(1);
    expect(deMilis(35_500)).toBe(35.5);
    expect(deMilis(1_234)).toBe(1.234);
  });
  it('rechaza lo que no es un decimal exacto de hasta 3 decimales', () => {
    for (const malo of [0.1 + 0.2, 1e-7, 1.0005, NaN, Infinity, '', 'abc', '1,5', '1.2345', null, undefined, {}]) {
      expect(() => aMilis(malo), String(malo)).toThrow();
    }
  });
  it('sumar y restar nunca acumulan error (0.1 + 0.2 = 0.3)', () => {
    expect(0.1 + 0.2).not.toBe(0.3); // el problema que se evita
    expect(sumar(0.1, 0.2)).toBe(0.3);
    expect(restar(35.5, 4.5)).toBe(31);
    expect(restar(0.3, 0.1)).toBe(0.2);
    let total = 0;
    for (let i = 0; i < 1000; i++) total = sumar(total, 0.001);
    expect(total).toBe(1);
  });
  it('lee columnas NUMERIC(12,3) en cualquier forma y rechaza corrupción', () => {
    expect(milisDesdeColumna('10.500')).toBe(10_500);
    expect(milisDesdeColumna('40')).toBe(40_000);
    expect(milisDesdeColumna({ toString: () => '35.5' })).toBe(35_500);
    expect(cantidadDesdeColumna(10.5)).toBe(10.5);
    expect(() => milisDesdeColumna('1.2345')).toThrow();
    expect(() => milisDesdeColumna('1e3')).toThrow();
  });
  it('forma canónica estable', () => {
    expect(textoCanonico(10.5)).toBe('10.500');
    expect(textoCanonico(3)).toBe('3.000');
    expect(textoCanonico(-0.25)).toBe('-0.250');
  });
});

describe('cantidad por unidad de venta', () => {
  it('kilogramo y litro admiten 0.25, 0.5, 1, 1.75 y 10.5', () => {
    for (const u of ['KILOGRAMO', 'LITRO']) {
      for (const v of [0.25, 0.5, 1, 1.75, 10.5]) expect(cantidadParaUnidad(v, u)).toBe(v);
      expect(() => cantidadParaUnidad('0.5', u)).toThrow(/número/); // el contrato de la API es un número JSON
    }
  });
  it('unidad, docena, manojo, paquete y gramo no admiten fracciones', () => {
    for (const u of ['UNIDAD', 'DOCENA', 'MANOJO', 'PAQUETE', 'GRAMO']) {
      expect(esFraccionable(u)).toBe(false);
      expect(cantidadParaUnidad(3, u)).toBe(3);
      expect(() => cantidadParaUnidad(1.5, u), u).toThrow(/unidades completas/);
    }
  });
  it('rechaza cero, negativos (salvo ajustes) y valores por encima del máximo', () => {
    expect(() => cantidadParaUnidad(0, 'KILOGRAMO')).toThrow();
    expect(() => cantidadParaUnidad(-1, 'KILOGRAMO')).toThrow();
    expect(cantidadParaUnidad(-1.5, 'KILOGRAMO', { permitirNegativa: true })).toBe(-1.5);
    expect(() => cantidadParaUnidad(0, 'KILOGRAMO', { permitirNegativa: true })).toThrow(/cero/);
    expect(() => cantidadParaUnidad(1_000_001, 'UNIDAD')).toThrow(/superar/);
    expect(() => cantidadParaUnidad('x', 'KILOGRAMO')).toThrow();
    expect(() => cantidadParaUnidad(true, 'KILOGRAMO')).toThrow();
  });
});

describe('subtotal exacto', () => {
  it('precio × cantidad en céntimos, mitad hacia arriba', () => {
    expect(subtotalCentimos(850, 10.5)).toBe(8_925); // S/ 8.50 × 10.5 kg = 89.25
    expect(subtotalCentimos(850, 0.25)).toBe(213); // 2.125 → 2.13
    expect(subtotalCentimos(850, 0.333)).toBe(283); // 2.8305 → 2.83
    expect(subtotalCentimos(350, 3)).toBe(1_050);
    expect(subtotalCentimos(1, 0.001)).toBe(0);
    expect(subtotalCentimos(1, 0.5)).toBe(1);
  });
  it('no pierde precisión con importes y cantidades máximos', () => {
    expect(subtotalCentimos(9_999_999_999, 10_000)).toBe(99_999_999_990_000);
  });
});
