/**
 * Configuración de los pagos en línea, leída SOLO en el backend (las credenciales nunca llegan al frontend ni a los logs).
 *
 * - `MERCADOPAGO_ENTORNO=prueba` es el ÚNICO entorno habilitado. `produccion` queda bloqueado hasta una decisión expresa
 *   (credenciales reales, cuentas de comerciantes vinculadas y modelo de distribución aprobado por Mercado Pago).
 * - `MERCADOPAGO_ACCESS_TOKEN`: access token de las CREDENCIALES DE PRUEBA de la aplicación.
 * - `MERCADOPAGO_WEBHOOK_SECRET`: clave secreta de la firma de webhooks (Tus integraciones > Webhooks).
 * - `MERCADOPAGO_NOTIFICACION_URL` (opcional): URL pública https del webhook. Sin ella, el estado llega por conciliación.
 * - `MERCADOPAGO_API_URL` (opcional): solo para pruebas locales contra un servidor simulado (http solo en localhost).
 * - `MERCADOPAGO_URL_CHECKOUT`: `sandbox_init_point` (por defecto en prueba) o `init_point`.
 * - `PAGOS_CONCILIACION_SEGUNDOS` (10 a 3600): consulta periódica de pagos en curso y reembolsos pendientes.
 */
export interface ConfiguracionPagos {
  /** null ⇒ pagos en línea desactivados. */
  entorno: 'PRUEBA' | null;
  accessToken: string;
  webhookSecreto: string;
  apiUrl: string;
  notificacionUrl: string | null;
  frontendUrl: string;
  campoUrlCheckout: 'sandbox_init_point' | 'init_point';
  /** Ventana aceptada para el `ts` de la firma. */
  toleranciaFirmaMs: number;
  /** Tiempo mínimo de reserva que debe quedar para iniciar un pago. */
  margenReservaMs: number;
  /** El pago se cierra antes de que venza la reserva (nunca se cobra una reserva ya liberada). */
  cierreAntesDeReservaMs: number;
  /** Vigencia máxima del enlace de pago: un checkout abandonado no deja el pedido bloqueado más tiempo. */
  duracionCheckoutMs: number;
  conciliacionSegundos: number | null;
}

export const CONFIGURACION_PAGOS = Symbol('CONFIGURACION_PAGOS');

const esUrl = (v: string) => {
  try {
    return new URL(v);
  } catch {
    return null;
  }
};
const esLocal = (u: URL) => ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);

export function leerConfiguracionPagos(env: Record<string, string | undefined>): { config: ConfiguracionPagos; problemas: string[] } {
  const problemas: string[] = [];
  const v = (k: string) => (env[k] ?? '').trim();
  const pedido = v('MERCADOPAGO_ENTORNO').toLowerCase();
  let entorno: 'PRUEBA' | null = null;
  if (pedido === 'prueba') entorno = 'PRUEBA';
  else if (pedido === 'produccion' || pedido === 'producción') problemas.push('MERCADOPAGO_ENTORNO=produccion no está autorizado: los pagos en línea quedan desactivados.');
  else if (pedido !== '') problemas.push(`MERCADOPAGO_ENTORNO «${pedido}» no es válido (use «prueba»).`);

  const accessToken = v('MERCADOPAGO_ACCESS_TOKEN');
  const webhookSecreto = v('MERCADOPAGO_WEBHOOK_SECRET');
  if (entorno && !accessToken) problemas.push('Falta MERCADOPAGO_ACCESS_TOKEN (credenciales de PRUEBA).');
  if (entorno && !webhookSecreto) problemas.push('Falta MERCADOPAGO_WEBHOOK_SECRET (firma de los webhooks).');

  const api = esUrl(v('MERCADOPAGO_API_URL') || 'https://api.mercadopago.com');
  const apiValida = !!api && (api.protocol === 'https:' || (api.protocol === 'http:' && esLocal(api)));
  if (!apiValida) problemas.push('MERCADOPAGO_API_URL debe ser https (http solo para un simulador en localhost).');

  const notif = v('MERCADOPAGO_NOTIFICACION_URL');
  const notifUrl = notif ? esUrl(notif) : null;
  const notifValida = !notif || (!!notifUrl && notifUrl.protocol === 'https:' && !esLocal(notifUrl));
  if (!notifValida) problemas.push('MERCADOPAGO_NOTIFICACION_URL debe ser una URL https pública.');

  const conc = v('PAGOS_CONCILIACION_SEGUNDOS');
  const conciliacionSegundos = /^[1-9]\d{1,3}$/.test(conc) && Number(conc) <= 3600 ? Number(conc) : null;
  const campo = v('MERCADOPAGO_URL_CHECKOUT') === 'init_point' ? 'init_point' : 'sandbox_init_point';

  const disponible = entorno !== null && !!accessToken && !!webhookSecreto && apiValida && notifValida;
  return {
    problemas,
    config: {
      entorno: disponible ? entorno : null,
      accessToken,
      webhookSecreto,
      apiUrl: (apiValida && api ? api : new URL('https://api.mercadopago.com')).toString().replace(/\/$/, ''),
      notificacionUrl: notif && notifValida && notifUrl ? notifUrl.toString() : null,
      frontendUrl: (v('FRONTEND_URL') || 'http://localhost:3001').replace(/\/$/, ''),
      campoUrlCheckout: campo,
      toleranciaFirmaMs: 10 * 60 * 1000,
      margenReservaMs: 15 * 60 * 1000,
      cierreAntesDeReservaMs: 5 * 60 * 1000,
      duracionCheckoutMs: 30 * 60 * 1000,
      conciliacionSegundos,
    },
  };
}
