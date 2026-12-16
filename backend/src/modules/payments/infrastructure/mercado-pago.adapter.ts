import type { ConfiguracionPagos } from '../application/configuracion.js';
import type { CheckoutCreado, PagoProveedor, PasarelaPagoPort, ReembolsoProveedor, SolicitudCheckout } from '../application/ports.js';
import { PasarelaNoDisponibleError, PasarelaRechazoSolicitudError } from '../domain/errors.js';
import { centimosDesdeImporte, numeroApiDesdeCentimos } from '../domain/importes.js';

type Fetch = typeof fetch;

/**
 * Adaptador de salida a la API REST de Mercado Pago (Checkout Pro + Payments + Refunds), documentación oficial (Perú):
 * - `POST /checkout/preferences` crea la preferencia (devuelve `id`, `init_point`, `sandbox_init_point`).
 * - `GET /v1/payments/{id}` consulta un pago; `GET /v1/payments/search?external_reference=` busca los de un intento.
 * - `POST /v1/payments/{id}/refunds` reembolsa (total sin cuerpo, parcial con `amount`), con `X-Idempotency-Key`.
 * El access token viaja SOLO en la cabecera Authorization y nunca se registra ni se incluye en errores.
 */
export class MercadoPagoAdapter implements PasarelaPagoPort {
  constructor(
    private readonly config: ConfiguracionPagos,
    private readonly http: Fetch = fetch,
    private readonly tiempoMaximoMs = 10_000,
  ) {}

  private async llamar(metodo: 'GET' | 'POST', ruta: string, cuerpo?: unknown, claveIdempotencia?: string): Promise<{ estado: number; datos: unknown }> {
    const cabeceras: Record<string, string> = { Authorization: `Bearer ${this.config.accessToken}`, Accept: 'application/json' };
    if (cuerpo !== undefined) cabeceras['Content-Type'] = 'application/json';
    if (claveIdempotencia) cabeceras['X-Idempotency-Key'] = claveIdempotencia;
    let r: Response;
    try {
      r = await this.http(`${this.config.apiUrl}${ruta}`, { method: metodo, headers: cabeceras, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo), signal: AbortSignal.timeout(this.tiempoMaximoMs) });
    } catch (e) {
      throw new PasarelaNoDisponibleError(e instanceof Error && e.name === 'TimeoutError' ? 'tiempo de espera agotado' : 'sin conexión');
    }
    const texto = await r.text().catch(() => '');
    let datos: unknown = null;
    try {
      datos = texto ? JSON.parse(texto) : null;
    } catch {
      datos = null;
    }
    if (r.status >= 500 || r.status === 429) throw new PasarelaNoDisponibleError(`HTTP ${r.status}`);
    if (r.status === 401 || r.status === 403) throw new PasarelaRechazoSolicitudError(r.status, 'credenciales sin permiso para esta operación');
    return { estado: r.status, datos };
  }

  private static mensaje(datos: unknown): string {
    const d = (datos ?? {}) as { message?: unknown; error?: unknown };
    const m = typeof d.message === 'string' ? d.message : typeof d.error === 'string' ? d.error : 'solicitud no válida';
    return m.slice(0, 200);
  }

  async crearCheckout(s: SolicitudCheckout): Promise<CheckoutCreado> {
    const desde = new Date();
    const https = s.urlsRetorno.exito.startsWith('https://');
    const cuerpo = {
      items: s.items.map((i) => ({ id: i.id, title: i.titulo.slice(0, 250), quantity: 1, currency_id: 'PEN', unit_price: numeroApiDesdeCentimos(i.montoCentimos) })),
      external_reference: s.referencia,
      metadata: { pago_id: s.referencia },
      back_urls: { success: s.urlsRetorno.exito, pending: s.urlsRetorno.pendiente, failure: s.urlsRetorno.fallo },
      // auto_return solo con URLs https (Mercado Pago lo rechaza con localhost).
      ...(https ? { auto_return: 'approved' } : {}),
      ...(s.urlNotificacion ? { notification_url: s.urlNotificacion } : {}),
      // Aprobado o rechazado al instante: sin pagos «pendientes» que se acrediten después de liberar la reserva.
      binary_mode: true,
      expires: true,
      expiration_date_from: desde.toISOString(),
      expiration_date_to: s.venceEn.toISOString(),
      date_of_expiration: s.venceEn.toISOString(),
      statement_descriptor: 'MERCADO ABASTOS',
    };
    const { estado, datos } = await this.llamar('POST', '/checkout/preferences', cuerpo, s.claveIdempotencia);
    if (estado !== 200 && estado !== 201) throw new PasarelaRechazoSolicitudError(estado, MercadoPagoAdapter.mensaje(datos));
    const d = (datos ?? {}) as Record<string, unknown>;
    const url = d[this.config.campoUrlCheckout] ?? d.init_point;
    if (typeof d.id !== 'string' || typeof url !== 'string' || !/^https:\/\//.test(url)) throw new PasarelaNoDisponibleError('respuesta sin enlace de pago');
    return { preferenciaId: d.id, urlCheckout: url };
  }

  static aPagoProveedor(d: unknown): PagoProveedor | null {
    const p = (d ?? {}) as Record<string, unknown>;
    if ((typeof p.id !== 'number' && typeof p.id !== 'string') || typeof p.status !== 'string') return null;
    let monto = -1;
    let reembolsado = 0;
    try {
      monto = centimosDesdeImporte(p.transaction_amount);
      reembolsado = p.transaction_amount_refunded == null ? 0 : centimosDesdeImporte(p.transaction_amount_refunded);
    } catch {
      monto = -1; // importe ilegible: nunca coincidirá con el esperado
    }
    return {
      id: String(p.id),
      estado: p.status,
      detalle: typeof p.status_detail === 'string' ? p.status_detail : null,
      referencia: typeof p.external_reference === 'string' ? p.external_reference : null,
      montoCentimos: monto,
      moneda: typeof p.currency_id === 'string' ? p.currency_id : '',
      montoReembolsadoCentimos: reembolsado,
    };
  }

  async consultarPago(id: string): Promise<PagoProveedor | null> {
    if (!/^\d{1,30}$/.test(id)) return null;
    const { estado, datos } = await this.llamar('GET', `/v1/payments/${id}`);
    if (estado === 404) return null;
    if (estado !== 200) throw new PasarelaRechazoSolicitudError(estado, MercadoPagoAdapter.mensaje(datos));
    return MercadoPagoAdapter.aPagoProveedor(datos);
  }

  async buscarPagosPorReferencia(referencia: string): Promise<PagoProveedor[]> {
    const q = new URLSearchParams({ external_reference: referencia, sort: 'date_created', criteria: 'desc', limit: '30' });
    const { estado, datos } = await this.llamar('GET', `/v1/payments/search?${q.toString()}`);
    if (estado !== 200) throw new PasarelaRechazoSolicitudError(estado, MercadoPagoAdapter.mensaje(datos));
    const resultados = ((datos ?? {}) as { results?: unknown }).results;
    return Array.isArray(resultados) ? resultados.map(MercadoPagoAdapter.aPagoProveedor).filter((p): p is PagoProveedor => p !== null && p.referencia === referencia) : [];
  }

  async reembolsar(d: { pagoProveedorId: string; montoCentimos?: number; claveIdempotencia: string }): Promise<ReembolsoProveedor> {
    if (!/^\d{1,30}$/.test(d.pagoProveedorId)) throw new PasarelaRechazoSolicitudError(400, 'id de pago no válido');
    const cuerpo = d.montoCentimos === undefined ? {} : { amount: numeroApiDesdeCentimos(d.montoCentimos) };
    const { estado, datos } = await this.llamar('POST', `/v1/payments/${d.pagoProveedorId}/refunds`, cuerpo, d.claveIdempotencia);
    if (estado !== 200 && estado !== 201) throw new PasarelaRechazoSolicitudError(estado, MercadoPagoAdapter.mensaje(datos));
    const r = (datos ?? {}) as Record<string, unknown>;
    if (typeof r.id !== 'number' && typeof r.id !== 'string') throw new PasarelaNoDisponibleError('respuesta de reembolso sin id');
    let monto = d.montoCentimos ?? 0;
    try {
      if (r.amount != null) monto = centimosDesdeImporte(r.amount);
    } catch {
      /* se conserva el solicitado */
    }
    return { id: String(r.id), estado: typeof r.status === 'string' ? r.status : 'desconocido', montoCentimos: monto };
  }
}
