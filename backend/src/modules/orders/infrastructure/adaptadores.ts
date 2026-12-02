import { randomInt } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ObtenerCarritoParaPedido, VaciarCarritoDelPedido } from '../../cart/index.js';
import { ConfirmarVentaReservada, LiberarReserva, ReservarInventario, StockInsuficienteError } from '../../inventory/index.js';
import { ListarIdsPuestosDeTitular, ListarIdsPuestosDeTrabajador, ObtenerPuestoParaProductos } from '../../merchants/index.js';
import { PrismaService } from '../../../shared/infrastructure/prisma/prisma.service.js';
import { db } from '../../../shared/infrastructure/prisma/unidad-de-trabajo.js';
import type { CarritoParaPedido, CarritoPort } from '../application/ports/carrito.port.js';
import { ConfiguracionReservaNoDisponibleError, type ConfiguracionReservaPort } from '../application/ports/configuracion-reserva.port.js';
import type { CierreReservaPort, PuestosPedidosPort } from '../application/ports/gestion.ports.js';
import type { GeneradorCodigoPort } from '../application/ports/generador-codigo.port.js';
import type { PagoEnLineaPort } from '../application/ports/pago-en-linea.port.js';
import type { RelojPort } from '../application/ports/reloj.port.js';
import { StockInsuficientePedidoError, type ReservaInventarioPort } from '../application/ports/reserva-inventario.port.js';
import type { UnidadDeTrabajo } from '../application/ports/unidad-de-trabajo.port.js';
import { generarCodigoPedido } from '../domain/codigo-pedido.js';

/** Carrito (solo `cart/index.ts`): lectura autoritativa y vaciado dentro de la unidad. */
@Injectable()
export class CarritoAdapter implements CarritoPort {
  constructor(
    @Inject(ObtenerCarritoParaPedido) private readonly obtener: ObtenerCarritoParaPedido,
    @Inject(VaciarCarritoDelPedido) private readonly vaciarCarrito: VaciarCarritoDelPedido,
  ) {}
  obtenerParaPedido(clienteId: string): Promise<CarritoParaPedido> {
    return this.obtener.ejecutar(clienteId);
  }
  vaciar(clienteId: string): Promise<void> {
    return this.vaciarCarrito.ejecutar(clienteId);
  }
}

/** Inventario (solo `inventory/index.ts`). Traduce la falta de stock al error propio de Pedidos (con el producto). */
@Injectable()
export class InventarioAdapter implements ReservaInventarioPort, CierreReservaPort {
  constructor(
    @Inject(ReservarInventario) private readonly reservarUc: ReservarInventario,
    @Inject(LiberarReserva) private readonly liberarUc: LiberarReserva,
    @Inject(ConfirmarVentaReservada) private readonly confirmarUc: ConfirmarVentaReservada,
  ) {}
  async reservar(c: { claveOperacion: string; items: { productoId: string; cantidad: number }[]; expiraEn: Date }): Promise<void> {
    try {
      await this.reservarUc.ejecutar(c);
    } catch (e) {
      if (e instanceof StockInsuficienteError) throw new StockInsuficientePedidoError((e as StockInsuficienteError & { productoId: string }).productoId);
      throw e;
    }
  }
  async confirmarVenta(claveOperacion: string): Promise<void> {
    await this.confirmarUc.ejecutar(claveOperacion);
  }
  async liberar(claveOperacion: string, motivo: string): Promise<void> {
    await this.liberarUc.ejecutar(claveOperacion, motivo);
  }
}

/** Puestos (solo `merchants/index.ts`): titular y trabajadores asignados. */
@Injectable()
export class PuestosPedidosAdapter implements PuestosPedidosPort {
  constructor(
    @Inject(ObtenerPuestoParaProductos) private readonly obtener: ObtenerPuestoParaProductos,
    @Inject(ListarIdsPuestosDeTitular) private readonly titular: ListarIdsPuestosDeTitular,
    @Inject(ListarIdsPuestosDeTrabajador) private readonly trabajador: ListarIdsPuestosDeTrabajador,
  ) {}
  async personal(puestoId: string) {
    const p = await this.obtener.ejecutar(puestoId);
    return p ? { usuarioIdTitular: p.usuarioIdTitular, usuarioIdsTrabajadores: p.usuarioIdsTrabajadores } : null;
  }
  idsDeTitular(usuarioId: string) {
    return this.titular.ejecutar(usuarioId);
  }
  idsDeTrabajador(usuarioId: string) {
    return this.trabajador.ejecutar(usuarioId);
  }
}

/** `PEDIDOS_RESERVA_MINUTOS`: entero de 1 a 8 cifras sin ceros a la izquierda. SIN valor predeterminado (falta ⇒ 503). */
@Injectable()
export class ConfiguracionReservaEntornoAdapter implements ConfiguracionReservaPort {
  constructor(@Inject(ConfigService) private readonly config: ConfigService) {}
  duracionMinutos(): number {
    const v = this.config.get<string>('PEDIDOS_RESERVA_MINUTOS');
    if (typeof v !== 'string' || !/^[1-9][0-9]{0,7}$/.test(v)) throw new ConfiguracionReservaNoDisponibleError();
    return Number(v);
  }
}

export class RelojSistema implements RelojPort {
  ahora(): Date {
    return new Date();
  }
}

/** Código `PED-XXXXXXXX` con aleatoriedad criptográfica. */
export class GeneradorCodigoCriptografico implements GeneradorCodigoPort {
  generar(): string {
    return generarCodigoPedido((max) => randomInt(max));
  }
}

/** Unidad de trabajo real: delega en `PrismaService.unidadDeTrabajo` (reintentos ante errores transitorios). */
@Injectable()
export class PostgresUnidadDeTrabajo implements UnidadDeTrabajo {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}
  ejecutar<T>(trabajo: () => Promise<T>): Promise<T> {
    return this.prisma.unidadDeTrabajo(trabajo);
  }
}

/**
 * ¿El pedido tiene un pago en línea en curso (enlace vigente)? Lee la tabla `pagos` del módulo Pagos en modo solo lectura:
 * es la única dependencia de Pedidos hacia Pagos y evita un ciclo entre módulos (Pagos sí usa la API pública de Pedidos).
 * Mientras sea true, un puesto no puede pasar el pedido a EN_PREPARACION como si fuera a cobrarse al recoger.
 */
@Injectable()
export class PagoEnLineaPrismaAdapter implements PagoEnLineaPort {
  private tablaExiste = false;
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}
  async hayPagoEnCurso(pedidoId: string): Promise<boolean> {
    // Una base sin la migración de pagos (p. ej. antes de desplegarla) no puede tener pagos en curso. Se comprueba sin
    // provocar un error SQL, que abortaría la transacción del llamador.
    if (!this.tablaExiste) {
      const [r] = await db(this.prisma).$queryRaw<{ existe: boolean }[]>`SELECT to_regclass('pagos') IS NOT NULL AS existe`;
      if (!r?.existe) return false;
      this.tablaExiste = true;
    }
    const filas = await db(this.prisma).$queryRaw<{ n: number }[]>`
      SELECT 1 AS n FROM pagos WHERE pedido_id = ${pedidoId}::uuid AND estado IN ('PENDIENTE', 'EN_PROCESO') AND vence_en > now() LIMIT 1`;
    return filas.length > 0;
  }
}
