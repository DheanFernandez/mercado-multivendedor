import { Inject, Injectable, Logger, Module, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CartModule } from '../cart/cart.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { MerchantsModule } from '../merchants/merchants.module.js';
import { CARRITO_PORT, type CarritoPort } from './application/ports/carrito.port.js';
import { CONFIGURACION_RESERVA_PORT, type ConfiguracionReservaPort } from './application/ports/configuracion-reserva.port.js';
import { GENERADOR_CODIGO_PORT } from './application/ports/generador-codigo.port.js';
import {
  CIERRE_RESERVA_PORT,
  GESTION_SUBPEDIDOS_REPOSITORY,
  PUESTOS_PEDIDOS_PORT,
  type CierreReservaPort,
  type GestionSubpedidosRepository,
  type PuestosPedidosPort,
} from './application/ports/gestion.ports.js';
import { PAGO_EN_LINEA_PORT, type PagoEnLineaPort } from './application/ports/pago-en-linea.port.js';
import { PEDIDO_REPOSITORY, type PedidoRepository } from './application/ports/pedido.repository.js';
import { RELOJ_PORT, type RelojPort } from './application/ports/reloj.port.js';
import { RESERVA_INVENTARIO_PORT, type ReservaInventarioPort } from './application/ports/reserva-inventario.port.js';
import { UNIDAD_DE_TRABAJO, type UnidadDeTrabajo } from './application/ports/unidad-de-trabajo.port.js';
import { CrearPedido } from './application/use-cases/crear-pedido.use-case.js';
import {
  CambiarEstadoSubpedido,
  CancelarPedido,
  ConsultarPedido,
  ExpirarPedidosVencidos,
  ListarPedidos,
  ListarSubpedidosGestion,
} from './application/use-cases/gestion-pedidos.use-cases.js';
import { PedidosParaPagos } from './application/use-cases/pedidos-para-pagos.js';
import { PedidosController } from './entry-adapters/pedidos.controller.js';
import {
  CarritoAdapter,
  ConfiguracionReservaEntornoAdapter,
  GeneradorCodigoCriptografico,
  InventarioAdapter,
  PagoEnLineaPrismaAdapter,
  PostgresUnidadDeTrabajo,
  PuestosPedidosAdapter,
  RelojSistema,
} from './infrastructure/adaptadores.js';
import { PrismaGestionSubpedidosRepository } from './infrastructure/prisma-gestion-subpedidos.repository.js';
import { PrismaPedidoRepository } from './infrastructure/prisma-pedido.repository.js';

/** Intervalo válido de la expiración periódica (10 s a 24 h), o null si la variable falta o no es válida. */
export function intervaloExpiracionSegundos(valor: string | undefined): number | null {
  if (!valor || !/^[1-9][0-9]{1,4}$/.test(valor) || Number(valor) > 86_400) return null;
  return Number(valor);
}

/**
 * Expiración periódica de pedidos no recogidos. Desactivada salvo que `PEDIDOS_EXPIRACION_SEGUNDOS` sea válida (las
 * pruebas HTTP con repositorios en memoria no la activan). Fiable ante reinicios y réplicas: no guarda estado en memoria
 * (cada ciclo consulta la base), se pone al día AL ARRANCAR (lo vencido mientras la API estuvo caída se expira enseguida)
 * y cada expiración bloquea su fila y es idempotente, de modo que dos instancias a la vez no duplican nada. Respaldo
 * externo opcional: `npm run pedidos:expirar` desde un cron (Render Cron Job).
 */
@Injectable()
export class ExpiracionPeriodicaPedidos implements OnModuleInit, OnModuleDestroy {
  private temporizador?: NodeJS.Timeout;
  private inicial?: NodeJS.Timeout;
  private enCurso = false;
  private readonly registro = new Logger('Pedidos');

  constructor(
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(ExpirarPedidosVencidos) private readonly expirar: ExpirarPedidosVencidos,
  ) {}

  onModuleInit() {
    const segundos = intervaloExpiracionSegundos(this.config.get<string>('PEDIDOS_EXPIRACION_SEGUNDOS'));
    if (segundos === null) return;
    // Puesta al día tras un reinicio, sin retrasar el arranque ni el health check.
    this.inicial = setTimeout(() => void this.ciclo(), 5_000);
    this.inicial.unref();
    this.temporizador = setInterval(() => void this.ciclo(), segundos * 1000);
    this.temporizador.unref();
  }

  /** Un ciclo de expiración; nunca dos a la vez en la misma instancia. Público para las pruebas. */
  async ciclo() {
    if (this.enCurso) return;
    this.enCurso = true;
    try {
      const { expirados } = await this.expirar.ejecutar();
      if (expirados > 0) this.registro.log(`${expirados} pedido(s) de puesto expirados; reservas liberadas.`);
    } catch (e) {
      this.registro.error(`La expiración de pedidos falló: ${e instanceof Error ? e.message : 'error desconocido'}`);
    } finally {
      this.enCurso = false;
    }
  }

  onModuleDestroy() {
    if (this.inicial) clearTimeout(this.inicial);
    if (this.temporizador) clearInterval(this.temporizador);
  }
}

/** Pedidos y subpedidos (spec 003 + checkout de recojo: pago presencial o, en PRUEBA, Mercado Pago). */
@Module({
  imports: [CartModule, InventoryModule, MerchantsModule],
  controllers: [PedidosController],
  providers: [
    { provide: GENERADOR_CODIGO_PORT, useClass: GeneradorCodigoCriptografico },
    { provide: RELOJ_PORT, useClass: RelojSistema },
    { provide: UNIDAD_DE_TRABAJO, useClass: PostgresUnidadDeTrabajo },
    { provide: PEDIDO_REPOSITORY, useClass: PrismaPedidoRepository },
    { provide: GESTION_SUBPEDIDOS_REPOSITORY, useClass: PrismaGestionSubpedidosRepository },
    { provide: CARRITO_PORT, useClass: CarritoAdapter },
    InventarioAdapter,
    { provide: RESERVA_INVENTARIO_PORT, useExisting: InventarioAdapter },
    { provide: CIERRE_RESERVA_PORT, useExisting: InventarioAdapter },
    { provide: PUESTOS_PEDIDOS_PORT, useClass: PuestosPedidosAdapter },
    { provide: CONFIGURACION_RESERVA_PORT, useClass: ConfiguracionReservaEntornoAdapter },
    {
      provide: CrearPedido,
      useFactory: (uow: UnidadDeTrabajo, pedidos: PedidoRepository, carrito: CarritoPort, inventario: ReservaInventarioPort, configuracion: ConfiguracionReservaPort, reloj: RelojPort) =>
        new CrearPedido({ uow, pedidos, carrito, inventario, configuracion, reloj }),
      inject: [UNIDAD_DE_TRABAJO, PEDIDO_REPOSITORY, CARRITO_PORT, RESERVA_INVENTARIO_PORT, CONFIGURACION_RESERVA_PORT, RELOJ_PORT],
    },
    { provide: ConsultarPedido, useFactory: (p: PedidoRepository) => new ConsultarPedido(p), inject: [PEDIDO_REPOSITORY] },
    { provide: ListarPedidos, useFactory: (p: PedidoRepository) => new ListarPedidos(p), inject: [PEDIDO_REPOSITORY] },
    {
      provide: CancelarPedido,
      useFactory: (u: UnidadDeTrabajo, p: PedidoRepository, g: GestionSubpedidosRepository, r: CierreReservaPort, reloj: RelojPort) => new CancelarPedido(u, p, g, r, reloj),
      inject: [UNIDAD_DE_TRABAJO, PEDIDO_REPOSITORY, GESTION_SUBPEDIDOS_REPOSITORY, CIERRE_RESERVA_PORT, RELOJ_PORT],
    },
    {
      provide: ListarSubpedidosGestion,
      useFactory: (g: GestionSubpedidosRepository, p: PuestosPedidosPort) => new ListarSubpedidosGestion(g, p),
      inject: [GESTION_SUBPEDIDOS_REPOSITORY, PUESTOS_PEDIDOS_PORT],
    },
    {
      provide: CambiarEstadoSubpedido,
      useFactory: (u: UnidadDeTrabajo, g: GestionSubpedidosRepository, p: PuestosPedidosPort, r: CierreReservaPort, reloj: RelojPort, pagos: PagoEnLineaPort) =>
        new CambiarEstadoSubpedido(u, g, p, r, reloj, pagos),
      inject: [UNIDAD_DE_TRABAJO, GESTION_SUBPEDIDOS_REPOSITORY, PUESTOS_PEDIDOS_PORT, CIERRE_RESERVA_PORT, RELOJ_PORT, PAGO_EN_LINEA_PORT],
    },
    {
      provide: ExpirarPedidosVencidos,
      useFactory: (u: UnidadDeTrabajo, g: GestionSubpedidosRepository, r: CierreReservaPort, reloj: RelojPort) => new ExpirarPedidosVencidos(u, g, r, reloj),
      inject: [UNIDAD_DE_TRABAJO, GESTION_SUBPEDIDOS_REPOSITORY, CIERRE_RESERVA_PORT, RELOJ_PORT],
    },
    ExpiracionPeriodicaPedidos,
    { provide: PAGO_EN_LINEA_PORT, useClass: PagoEnLineaPrismaAdapter },
    {
      provide: PedidosParaPagos,
      useFactory: (p: PedidoRepository, g: GestionSubpedidosRepository, r: CierreReservaPort, reloj: RelojPort) => new PedidosParaPagos(p, g, r, reloj),
      inject: [PEDIDO_REPOSITORY, GESTION_SUBPEDIDOS_REPOSITORY, CIERRE_RESERVA_PORT, RELOJ_PORT],
    },
  ],
  /** API pública para el módulo Pagos (`orders/index.ts`). */
  exports: [PedidosParaPagos],
})
export class OrdersModule {}
