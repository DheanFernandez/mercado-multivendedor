import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Verificación de la firma de las notificaciones de Mercado Pago (documentación oficial, «Webhooks», 2026-12-02):
 * 1. La cabecera `x-signature` trae `ts=<milisegundos>,v1=<firma>`.
 * 2. Plantilla: `id:[data.id];request-id:[x-request-id];ts:[ts];` — `data.id` sale de la QUERY de la URL y, si es
 *    alfanumérico, va en minúsculas. Las partes que no llegan se omiten de la plantilla.
 * 3. Firma = HMAC-SHA256 hexadecimal de la plantilla con la clave secreta del webhook; debe coincidir EXACTAMENTE con v1.
 * Además se rechazan las firmas fuera de una ventana de tiempo (evita reutilizar una notificación antigua).
 */
export interface DatosFirma {
  xSignature: string | undefined;
  xRequestId: string | undefined;
  dataId: string | undefined;
  secreto: string;
  ahoraMs: number;
  toleranciaMs: number;
}

export type ResultadoFirma = { valida: true; tsMs: number } | { valida: false; motivo: 'SIN_FIRMA' | 'FORMATO' | 'FUERA_DE_PLAZO' | 'NO_COINCIDE' | 'SIN_SECRETO' };

export function plantillaFirma(dataId: string | undefined, xRequestId: string | undefined, ts: string): string {
  const id = dataId && /^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId;
  return `${id ? `id:${id};` : ''}${xRequestId ? `request-id:${xRequestId};` : ''}ts:${ts};`;
}

export function verificarFirmaMercadoPago(d: DatosFirma): ResultadoFirma {
  if (!d.secreto) return { valida: false, motivo: 'SIN_SECRETO' };
  if (!d.xSignature) return { valida: false, motivo: 'SIN_FIRMA' };
  const partes = new Map(
    d.xSignature.split(',').map((p) => {
      const i = p.indexOf('=');
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()] as const;
    }),
  );
  const ts = partes.get('ts');
  const v1 = partes.get('v1');
  if (!ts || !/^\d{10,16}$/.test(ts) || !v1 || !/^[0-9a-f]{64}$/i.test(v1)) return { valida: false, motivo: 'FORMATO' };
  // `ts` está en milisegundos según la documentación; si llegara en segundos (10 dígitos) se normaliza igual.
  const tsMs = ts.length <= 10 ? Number(ts) * 1000 : Number(ts);
  if (Math.abs(d.ahoraMs - tsMs) > d.toleranciaMs) return { valida: false, motivo: 'FUERA_DE_PLAZO' };
  const esperada = createHmac('sha256', d.secreto).update(plantillaFirma(d.dataId, d.xRequestId, ts)).digest();
  const recibida = Buffer.from(v1.toLowerCase(), 'hex');
  if (recibida.length !== esperada.length || !timingSafeEqual(recibida, esperada)) return { valida: false, motivo: 'NO_COINCIDE' };
  return { valida: true, tsMs };
}
