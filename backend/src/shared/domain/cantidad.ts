import { ErrorDeValidacion } from './errors.js';

/**
 * Cantidades de mercadería con decimales EXACTOS (peso o volumen: 0.25 kg, 10.5 kg).
 *
 * En la base de datos son NUMERIC(12,3). En el dominio se opera siempre en milésimas enteras (1 kg = 1000): sumar,
 * restar y comparar enteros nunca acumula el error de la coma flotante (0.1 + 0.2). Los valores que entran o salen por la
 * API siguen siendo números JSON (10.5), que con a lo sumo 3 decimales se convierten sin pérdida en ambos sentidos.
 */
export const ESCALA = 1000;
export const DECIMALES = 3;

/** Unidades fraccionables: se venden por peso o volumen. El resto (unidad, docena, manojo, paquete, gramo) es indivisible. */
const UNIDADES_FRACCIONABLES: ReadonlySet<string> = new Set(['KILOGRAMO', 'LITRO']);

export const esFraccionable = (unidadVenta: string): boolean => UNIDADES_FRACCIONABLES.has(unidadVenta);

const FORMATO = /^-?\d{1,9}(\.\d{1,3})?$/;

/**
 * Número (o texto decimal) → milésimas enteras. Rechaza lo que no sea un decimal exacto de hasta 3 decimales: nunca redondea
 * en silencio (p. ej. 0.30000000000000004, 1e-7 o NaN no son cantidades válidas).
 */
export function aMilis(valor: unknown): number {
  const texto = typeof valor === 'number' && Number.isFinite(valor) ? String(valor) : typeof valor === 'string' ? valor.trim() : '';
  if (!FORMATO.test(texto)) throw new ErrorDeValidacion('La cantidad debe ser un número con hasta 3 decimales.');
  const negativo = texto.startsWith('-');
  const [entero, decimales = ''] = texto.replace('-', '').split('.');
  const milis = Number(entero) * ESCALA + Number(decimales.padEnd(DECIMALES, '0'));
  return negativo ? -milis : milis;
}

/** Milésimas enteras → número (el cociente de un entero entre 1000 es el decimal más cercano: 10500 → 10.5). */
export function deMilis(milis: number): number {
  if (!Number.isSafeInteger(milis)) throw new Error(`Milésimas inválidas: ${milis}.`);
  return milis / ESCALA;
}

/** Lectura de una columna NUMERIC(12,3) (número, texto o `Decimal`): exacta o error (corrupción de datos). */
export function milisDesdeColumna(valor: { toString(): string } | number | string): number {
  const texto = typeof valor === 'number' ? valor.toFixed(DECIMALES) : valor.toString();
  const m = /^(-?)(\d{1,12})(?:\.(\d{1,}))?$/.exec(texto);
  if (!m || (m[3] ?? '').replace(/0+$/, '').length > DECIMALES) throw new Error(`Cantidad no representable en milésimas exactas: «${texto}».`);
  const milis = Number(m[2]) * ESCALA + Number((m[3] ?? '').padEnd(DECIMALES, '0').slice(0, DECIMALES));
  return m[1] === '-' ? -milis : milis;
}

/** Normaliza un valor de columna a número exacto (con ≤ 3 decimales). */
export const cantidadDesdeColumna = (valor: { toString(): string } | number | string): number => deMilis(milisDesdeColumna(valor));

export const sumar = (a: number, b: number): number => deMilis(aMilis(a) + aMilis(b));
export const restar = (a: number, b: number): number => deMilis(aMilis(a) - aMilis(b));

/** Forma canónica con 3 decimales («10.500»): estable para huellas y comparaciones de texto. */
export const textoCanonico = (cantidad: number): string => {
  const m = aMilis(cantidad);
  const signo = m < 0 ? '-' : '';
  const a = Math.abs(m);
  return `${signo}${Math.trunc(a / ESCALA)}.${String(a % ESCALA).padStart(DECIMALES, '0')}`;
};

/** Cantidad máxima por operación (evita desbordes y entradas absurdas). */
export const MAX_CANTIDAD = 1_000_000;

/**
 * Valida una cantidad recibida por la API para una unidad de venta: número positivo (o con signo si `permitirNegativa`),
 * distinto de cero y sin fracciones si la unidad es indivisible. Devuelve el número exacto.
 */
export function cantidadParaUnidad(
  valor: unknown,
  unidadVenta: string,
  { permitirNegativa = false, maximo = MAX_CANTIDAD }: { permitirNegativa?: boolean; maximo?: number } = {},
): number {
  if (typeof valor !== 'number') throw new ErrorDeValidacion('La cantidad debe ser un número.'); // el contrato de la API es un número JSON
  const milis = aMilis(valor);
  if (milis === 0) throw new ErrorDeValidacion(permitirNegativa ? 'La cantidad no puede ser cero.' : 'La cantidad debe ser mayor que cero.');
  if (milis < 0 && !permitirNegativa) throw new ErrorDeValidacion('La cantidad debe ser mayor que cero.');
  if (Math.abs(milis) > maximo * ESCALA) throw new ErrorDeValidacion(`La cantidad no puede superar ${maximo}.`);
  if (!esFraccionable(unidadVenta) && milis % ESCALA !== 0) {
    throw new ErrorDeValidacion('Este producto se vende por unidades completas: la cantidad no admite decimales.');
  }
  return deMilis(milis);
}

/**
 * Subtotal en céntimos = precio (céntimos) × cantidad, redondeado a céntimo entero con «mitad hacia arriba» (la misma regla
 * que `round()` de PostgreSQL sobre NUMERIC positivos). Usa BigInt: precio × milésimas puede superar los enteros exactos de JS.
 */
export function subtotalCentimos(precioCentimos: number, cantidad: number): number {
  const milis = aMilis(cantidad);
  if (!Number.isSafeInteger(precioCentimos) || precioCentimos < 0 || milis < 0) throw new Error('Precio o cantidad inválidos para el subtotal.');
  const e = BigInt(ESCALA);
  const producto = BigInt(precioCentimos) * BigInt(milis);
  const resultado = Number((producto + e / 2n) / e);
  if (!Number.isSafeInteger(resultado)) throw new Error('Subtotal fuera del rango exacto.');
  return resultado;
}

/** Cantidad positiva de hasta 3 decimales sin conocer la unidad (reservas internas: la divisibilidad ya la validó quien arma el carrito). */
export function cantidadPositiva(valor: unknown, maximo = MAX_CANTIDAD): number {
  if (typeof valor !== 'number') throw new ErrorDeValidacion('La cantidad debe ser un número.');
  const milis = aMilis(valor);
  if (milis <= 0) throw new ErrorDeValidacion('La cantidad debe ser mayor que cero.');
  if (milis > maximo * ESCALA) throw new ErrorDeValidacion(`La cantidad no puede superar ${maximo}.`);
  return deMilis(milis);
}
