import { ErrorDeValidacion } from '../../../shared/domain/errors.js';

/**
 * Importes del módulo Pagos: SIEMPRE céntimos enteros. La pasarela recibe y devuelve importes como números JSON
 * («24.5»): la conversión se hace por TEXTO (sin multiplicar ni dividir números de coma flotante), y solo en el borde.
 */
const DECIMAL = /^(0|[1-9]\d{0,11})(?:\.(\d{1,2}))?$/;

/** «24.5» | 24.5 | «24.50» → 2450. Rechaza negativos, más de 2 decimales, notación científica y valores no numéricos. */
export function centimosDesdeImporte(valor: unknown): number {
  const texto = typeof valor === 'number' ? (Number.isFinite(valor) ? String(valor) : '') : typeof valor === 'string' ? valor.trim() : '';
  const m = DECIMAL.exec(texto);
  if (!m) throw new ErrorDeValidacion(`Importe no válido: ${JSON.stringify(valor)}.`);
  const enteros = Number(m[1]);
  const decimales = Number((m[2] ?? '').padEnd(2, '0'));
  const c = enteros * 100 + decimales;
  if (!Number.isSafeInteger(c)) throw new ErrorDeValidacion('Importe fuera de rango.');
  return c;
}

/** 2450 → «24.50» (texto exacto). */
export function textoDesdeCentimos(c: number): string {
  if (!Number.isSafeInteger(c) || c < 0) throw new ErrorDeValidacion('Importe en céntimos no válido.');
  return `${Math.trunc(c / 100)}.${String(c % 100).padStart(2, '0')}`;
}

/**
 * 2450 → 24.5 (número JSON para la API de la pasarela). Se construye desde el TEXTO decimal exacto: el número resultante es
 * la representación más cercana de ese decimal y vuelve a dar el mismo texto al serializarse (sin errores de redondeo).
 */
export const numeroApiDesdeCentimos = (c: number): number => Number(textoDesdeCentimos(c));
