import { Body, Controller, Get, Headers, Inject, Param, Post, Query } from '@nestjs/common';
import type { Actor } from '../../../shared/domain/actor.js';
import { ActorRequerido, Public } from '../../../shared/http/actor.js';
import type { RegistroPago, ServiciosPagos } from '../application/ports.js';
import { SERVICIOS_PAGOS } from '../application/ports.js';
import {
  ConciliarPagosAdministracion,
  ConsultarDisponibilidadPagos,
  ConsultarPagoDelPedido,
  IniciarPagoEnLinea,
  ListarPagosAdministracion,
  ProcesarNotificacionMercadoPago,
  VerificarPagoDelPedido,
  vistaPago,
} from '../application/pagos.use-cases.js';
import { FirmaInvalidaError } from '../domain/errors.js';

const entero = (v?: string) => (v === undefined ? undefined : Number(v));

/**
 * Pagos en línea (ADR-005). El cliente solo inicia y consulta; el estado lo fijan el webhook firmado y la consulta a la API
 * de la pasarela. Nada de esto expone credenciales: la respuesta pública de disponibilidad solo dice si está activo.
 */
@Controller('api/v1')
export class PagosController {
  constructor(
    @Inject(ConsultarDisponibilidadPagos) private readonly disponibilidad: ConsultarDisponibilidadPagos,
    @Inject(IniciarPagoEnLinea) private readonly iniciar: IniciarPagoEnLinea,
    @Inject(ConsultarPagoDelPedido) private readonly consultar: ConsultarPagoDelPedido,
    @Inject(VerificarPagoDelPedido) private readonly verificar: VerificarPagoDelPedido,
    @Inject(ProcesarNotificacionMercadoPago) private readonly notificacion: ProcesarNotificacionMercadoPago,
    @Inject(ListarPagosAdministracion) private readonly listar: ListarPagosAdministracion,
    @Inject(ConciliarPagosAdministracion) private readonly conciliar: ConciliarPagosAdministracion,
    @Inject(SERVICIOS_PAGOS) private readonly s: ServiciosPagos,
  ) {}

  private vista(p: RegistroPago | null) {
    return { pago: p ? vistaPago(p, this.s.ahora()) : null };
  }

  @Public()
  @Get('pagos/disponibilidad')
  verDisponibilidad() {
    return this.disponibilidad.ejecutar();
  }

  /** Crea (o reutiliza) el intento de pago y devuelve el enlace de Checkout Pro. */
  @Post('pedidos/:id/pago-en-linea')
  async iniciarPago(@Param('id') id: string, @ActorRequerido() actor: Actor) {
    return this.vista(await this.iniciar.ejecutar(actor, id));
  }

  @Get('pedidos/:id/pago-en-linea')
  async verPago(@Param('id') id: string, @ActorRequerido() actor: Actor) {
    return this.vista(await this.consultar.ejecutar(actor, id));
  }

  /** Al volver del checkout: consulta a la pasarela (la URL de retorno no cambia nada por sí sola). */
  @Post('pedidos/:id/pago-en-linea/verificacion')
  async verificarPago(@Param('id') id: string, @ActorRequerido() actor: Actor) {
    return this.vista(await this.verificar.ejecutar(actor, id));
  }

  /**
   * Webhook de Mercado Pago. Público (no hay usuario) pero FIRMADO: sin firma válida responde 401 y no consulta nada.
   * Responde 200 en cuanto la notificación quedó registrada y procesada; ante una caída de la pasarela responde 503 para
   * que Mercado Pago la reintente.
   */
  @Public()
  @Post('pagos/webhooks/mercado-pago')
  async webhook(
    @Body() cuerpo: unknown,
    @Headers('x-signature') xSignature?: string,
    @Headers('x-request-id') xRequestId?: string,
    @Query('data.id') dataId?: string,
    @Query('type') tipo?: string,
  ) {
    const r = await this.notificacion.ejecutar({
      xSignature: typeof xSignature === 'string' ? xSignature : undefined,
      xRequestId: typeof xRequestId === 'string' ? xRequestId : undefined,
      dataIdQuery: typeof dataId === 'string' ? dataId : undefined,
      tipoQuery: typeof tipo === 'string' ? tipo : undefined,
      cuerpo,
    });
    if (r.estado === 'FIRMA_INVALIDA') throw new FirmaInvalidaError(r.motivo);
    return { recibido: true };
  }

  @Get('admin/pagos')
  async pagosAdministracion(@ActorRequerido() actor: Actor, @Query('estado') estado?: string, @Query('pagina') pagina?: string, @Query('limite') limite?: string) {
    const r = await this.listar.ejecutar(actor, { estado, pagina: entero(pagina), limite: entero(limite) });
    const ahora = this.s.ahora();
    return { ...r, datos: r.datos.map((p) => ({ ...vistaPago(p, ahora), urlCheckout: undefined, estadoProveedor: p.estadoProveedor, detalleProveedor: p.detalleProveedor, pagoProveedorId: p.pagoProveedorId, creadoEn: p.creadoEn })) };
  }

  @Post('admin/pagos/conciliacion')
  conciliacion(@ActorRequerido() actor: Actor) {
    return this.conciliar.ejecutar(actor);
  }
}
