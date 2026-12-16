import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger, Module, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../shared/infrastructure/prisma/prisma.service.js';
import { PedidosParaPagos } from '../orders/index.js';
import { OrdersModule } from '../orders/orders.module.js';
import { CONFIGURACION_PAGOS, leerConfiguracionPagos, type ConfiguracionPagos } from './application/configuracion.js';
import {
  ConciliarPagos,
  ConciliarPagosAdministracion,
  ConsultarDisponibilidadPagos,
  ConsultarPagoDelPedido,
  IniciarPagoEnLinea,
  ListarPagosAdministracion,
  ProcesarNotificacionMercadoPago,
  ProcesarReembolsos,
  SincronizarPago,
  VerificarPagoDelPedido,
} from './application/pagos.use-cases.js';
import {
  PAGO_REPOSITORY,
  PASARELA_PAGO_PORT,
  PEDIDOS_PARA_PAGOS_PORT,
  SERVICIOS_PAGOS,
  type PagoRepository,
  type PasarelaPagoPort,
  type PedidosParaPagosPort,
  type ServiciosPagos,
} from './application/ports.js';
import { PagosController } from './entry-adapters/pagos.controller.js';
import { MercadoPagoAdapter } from './infrastructure/mercado-pago.adapter.js';
import { PrismaPagoRepository } from './infrastructure/prisma-pago.repository.js';

const VARIABLES = [
  'MERCADOPAGO_ENTORNO',
  'MERCADOPAGO_ACCESS_TOKEN',
  'MERCADOPAGO_WEBHOOK_SECRET',
  'MERCADOPAGO_API_URL',
  'MERCADOPAGO_NOTIFICACION_URL',
  'MERCADOPAGO_URL_CHECKOUT',
  'PAGOS_CONCILIACION_SEGUNDOS',
  'FRONTEND_URL',
] as const;

/**
 * Conciliación periódica (webhooks perdidos, intentos vencidos, devoluciones pendientes). Solo con los pagos en línea
 * activos. Sin estado en memoria: cada pago se bloquea y cada reembolso lleva su clave de idempotencia, de modo que dos
 * instancias a la vez no duplican nada.
 */
@Injectable()
export class ConciliacionPeriodicaPagos implements OnModuleInit, OnModuleDestroy {
  private temporizador?: NodeJS.Timeout;
  private enCurso = false;
  private readonly registro = new Logger('Pagos');

  constructor(
    @Inject(CONFIGURACION_PAGOS) private readonly config: ConfiguracionPagos,
    @Inject(ConciliarPagos) private readonly conciliar: ConciliarPagos,
  ) {}

  onModuleInit() {
    if (this.config.entorno === null) return;
    const segundos = this.config.conciliacionSegundos ?? 120;
    this.temporizador = setInterval(() => void this.ciclo(), segundos * 1000);
    this.temporizador.unref();
  }

  async ciclo() {
    if (this.enCurso) return;
    this.enCurso = true;
    try {
      const r = await this.conciliar.ejecutar();
      if (r.cerrados || r.reembolsosParciales || r.reembolsos.aprobados || r.reembolsos.fallidos) this.registro.log(`Conciliación: ${JSON.stringify(r)}`);
    } catch (e) {
      this.registro.error(`La conciliación de pagos falló: ${e instanceof Error ? e.message : 'error desconocido'}`);
    } finally {
      this.enCurso = false;
    }
  }

  onModuleDestroy() {
    if (this.temporizador) clearInterval(this.temporizador);
  }
}

/** Pagos en línea con Mercado Pago (ADR-005). Solo entorno de PRUEBA; sin credenciales, desactivado. */
@Module({
  imports: [OrdersModule],
  controllers: [PagosController],
  providers: [
    {
      provide: CONFIGURACION_PAGOS,
      useFactory: (c: ConfigService): ConfiguracionPagos => {
        const env = Object.fromEntries(VARIABLES.map((k) => [k, c.get<string>(k)]));
        const { config, problemas } = leerConfiguracionPagos(env);
        const registro = new Logger('Pagos');
        for (const p of problemas) registro.warn(p);
        registro.log(config.entorno ? 'Mercado Pago activo en entorno de PRUEBA (sin dinero real).' : 'Pagos en línea desactivados: solo pago al recoger.');
        return config;
      },
      inject: [ConfigService],
    },
    {
      provide: SERVICIOS_PAGOS,
      useFactory: (prisma: PrismaService): ServiciosPagos => ({ ahora: () => new Date(), nuevoId: () => randomUUID(), unidad: (t) => prisma.unidadDeTrabajo(t) }),
      inject: [PrismaService],
    },
    { provide: PAGO_REPOSITORY, useClass: PrismaPagoRepository },
    { provide: PASARELA_PAGO_PORT, useFactory: (c: ConfiguracionPagos) => new MercadoPagoAdapter(c), inject: [CONFIGURACION_PAGOS] },
    { provide: PEDIDOS_PARA_PAGOS_PORT, useExisting: PedidosParaPagos },
    { provide: ConsultarDisponibilidadPagos, useFactory: (c: ConfiguracionPagos) => new ConsultarDisponibilidadPagos(c), inject: [CONFIGURACION_PAGOS] },
    {
      provide: ProcesarReembolsos,
      useFactory: (r: PagoRepository, p: PasarelaPagoPort, s: ServiciosPagos) => new ProcesarReembolsos(r, p, s),
      inject: [PAGO_REPOSITORY, PASARELA_PAGO_PORT, SERVICIOS_PAGOS],
    },
    {
      provide: SincronizarPago,
      useFactory: (r: PagoRepository, ped: PedidosParaPagosPort, s: ServiciosPagos, re: ProcesarReembolsos) => new SincronizarPago(r, ped, s, re),
      inject: [PAGO_REPOSITORY, PEDIDOS_PARA_PAGOS_PORT, SERVICIOS_PAGOS, ProcesarReembolsos],
    },
    {
      provide: ConciliarPagos,
      useFactory: (r: PagoRepository, p: PasarelaPagoPort, ped: PedidosParaPagosPort, si: SincronizarPago, re: ProcesarReembolsos, s: ServiciosPagos) => new ConciliarPagos(r, p, ped, si, re, s),
      inject: [PAGO_REPOSITORY, PASARELA_PAGO_PORT, PEDIDOS_PARA_PAGOS_PORT, SincronizarPago, ProcesarReembolsos, SERVICIOS_PAGOS],
    },
    {
      provide: IniciarPagoEnLinea,
      useFactory: (c: ConfiguracionPagos, ped: PedidosParaPagosPort, r: PagoRepository, p: PasarelaPagoPort, s: ServiciosPagos, co: ConciliarPagos) => new IniciarPagoEnLinea(c, ped, r, p, s, co),
      inject: [CONFIGURACION_PAGOS, PEDIDOS_PARA_PAGOS_PORT, PAGO_REPOSITORY, PASARELA_PAGO_PORT, SERVICIOS_PAGOS, ConciliarPagos],
    },
    {
      provide: ConsultarPagoDelPedido,
      useFactory: (c: ConfiguracionPagos, ped: PedidosParaPagosPort, r: PagoRepository) => new ConsultarPagoDelPedido(c, ped, r),
      inject: [CONFIGURACION_PAGOS, PEDIDOS_PARA_PAGOS_PORT, PAGO_REPOSITORY],
    },
    {
      provide: VerificarPagoDelPedido,
      useFactory: (c: ConsultarPagoDelPedido, r: PagoRepository, p: PasarelaPagoPort, si: SincronizarPago, s: ServiciosPagos) => new VerificarPagoDelPedido(c, r, p, si, s),
      inject: [ConsultarPagoDelPedido, PAGO_REPOSITORY, PASARELA_PAGO_PORT, SincronizarPago, SERVICIOS_PAGOS],
    },
    {
      provide: ProcesarNotificacionMercadoPago,
      useFactory: (c: ConfiguracionPagos, r: PagoRepository, p: PasarelaPagoPort, si: SincronizarPago, s: ServiciosPagos) => new ProcesarNotificacionMercadoPago(c, r, p, si, s),
      inject: [CONFIGURACION_PAGOS, PAGO_REPOSITORY, PASARELA_PAGO_PORT, SincronizarPago, SERVICIOS_PAGOS],
    },
    { provide: ListarPagosAdministracion, useFactory: (r: PagoRepository) => new ListarPagosAdministracion(r), inject: [PAGO_REPOSITORY] },
    { provide: ConciliarPagosAdministracion, useFactory: (c: ConciliarPagos) => new ConciliarPagosAdministracion(c), inject: [ConciliarPagos] },
    ConciliacionPeriodicaPagos,
  ],
})
export class PaymentsModule {}
