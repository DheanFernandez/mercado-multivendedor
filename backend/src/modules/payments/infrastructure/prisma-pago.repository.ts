import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { UnidadDeTrabajoRequeridaError } from '../../../shared/domain/unidad-de-trabajo.error.js';
import { type ClienteTransaccional, transaccionVigente } from '../../../shared/infrastructure/prisma/contexto-transaccional.js';
import { PrismaService } from '../../../shared/infrastructure/prisma/prisma.service.js';
import { db } from '../../../shared/infrastructure/prisma/unidad-de-trabajo.js';
import type { CambiosPago, PagoRepository, RegistroPago, RegistroReembolso } from '../application/ports.js';
import { PagoActivoExistenteError } from '../application/ports.js';
import type { EstadoPago } from '../domain/estado-pago.js';
import { centimosDesdeImporte, textoDesdeCentimos } from '../domain/importes.js';

type FilaPago = Prisma.PagoGetPayload<object>;
type FilaReembolso = Prisma.ReembolsoPagoGetPayload<object>;

const centimos = (d: { toFixed(): string }) => centimosDesdeImporte(d.toFixed());

const aPago = (f: FilaPago): RegistroPago => ({
  id: f.id,
  pedidoId: f.pedidoId,
  entorno: f.entorno,
  estado: f.estado,
  montoCentimos: centimos(f.monto),
  moneda: f.moneda,
  preferenciaId: f.preferenciaId,
  urlCheckout: f.urlCheckout,
  pagoProveedorId: f.pagoProveedorId,
  estadoProveedor: f.estadoProveedor,
  detalleProveedor: f.detalleProveedor,
  montoReembolsadoCentimos: centimos(f.montoReembolsado),
  venceEn: f.venceEn,
  creadoEn: f.creadoEn,
  actualizadoEn: f.actualizadoEn,
});

const aReembolso = (f: FilaReembolso): RegistroReembolso => ({
  id: f.id,
  pagoId: f.pagoId,
  subpedidoId: f.subpedidoId,
  pagoProveedorId: f.pagoProveedorId,
  montoCentimos: centimos(f.monto),
  motivo: f.motivo,
  clave: f.clave,
  estado: f.estado,
  reembolsoProveedorId: f.reembolsoProveedorId,
  intentos: f.intentos,
  error: f.error,
});

const esUnico = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
const ACTIVOS: EstadoPago[] = ['PENDIENTE', 'EN_PROCESO', 'APROBADO'];

/** Pagos sobre PostgreSQL. Importes en NUMERIC exacto ↔ céntimos enteros por texto (nunca coma flotante). */
@Injectable()
export class PrismaPagoRepository implements PagoRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private unidad(operacion: string): ClienteTransaccional {
    const tx = transaccionVigente();
    if (!tx) throw new UnidadDeTrabajoRequeridaError(operacion);
    return tx;
  }

  async crear(p: Pick<RegistroPago, 'id' | 'pedidoId' | 'entorno' | 'montoCentimos' | 'moneda' | 'venceEn'>, ahora: Date): Promise<RegistroPago> {
    try {
      const f = await db(this.prisma).pago.create({
        data: { id: p.id, pedidoId: p.pedidoId, proveedor: 'MERCADO_PAGO', entorno: p.entorno, monto: textoDesdeCentimos(p.montoCentimos), moneda: p.moneda, venceEn: p.venceEn, creadoEn: ahora, actualizadoEn: ahora },
      });
      return aPago(f);
    } catch (e) {
      // Índice único parcial `pagos_un_activo_por_pedido`: otra solicitud creó antes el intento activo.
      if (esUnico(e)) throw new PagoActivoExistenteError();
      throw e;
    }
  }

  async bloquear(id: string): Promise<RegistroPago | null> {
    const tx = this.unidad('bloquear pago');
    const filas = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM pagos WHERE id = ${id}::uuid FOR UPDATE`;
    if (filas.length === 0) return null;
    const f = await tx.pago.findUnique({ where: { id } });
    return f ? aPago(f) : null;
  }

  async buscarPorId(id: string): Promise<RegistroPago | null> {
    const f = await db(this.prisma).pago.findUnique({ where: { id } });
    return f ? aPago(f) : null;
  }

  async activoDelPedido(pedidoId: string): Promise<RegistroPago | null> {
    const f = await db(this.prisma).pago.findFirst({ where: { pedidoId, estado: { in: ACTIVOS } } });
    return f ? aPago(f) : null;
  }

  async ultimoDelPedido(pedidoId: string): Promise<RegistroPago | null> {
    // El activo (si lo hay) manda; si no, el más reciente.
    const activo = await this.activoDelPedido(pedidoId);
    if (activo) return activo;
    const f = await db(this.prisma).pago.findFirst({ where: { pedidoId }, orderBy: [{ creadoEn: 'desc' }, { id: 'desc' }] });
    return f ? aPago(f) : null;
  }

  async actualizar(id: string, c: CambiosPago, ahora: Date): Promise<RegistroPago> {
    const f = await db(this.prisma).pago.update({
      where: { id },
      data: {
        ...(c.estado !== undefined ? { estado: c.estado } : {}),
        ...(c.preferenciaId !== undefined ? { preferenciaId: c.preferenciaId } : {}),
        ...(c.urlCheckout !== undefined ? { urlCheckout: c.urlCheckout } : {}),
        ...(c.pagoProveedorId !== undefined ? { pagoProveedorId: c.pagoProveedorId } : {}),
        ...(c.estadoProveedor !== undefined ? { estadoProveedor: c.estadoProveedor?.slice(0, 60) ?? null } : {}),
        ...(c.detalleProveedor !== undefined ? { detalleProveedor: c.detalleProveedor?.slice(0, 120) ?? null } : {}),
        ...(c.montoReembolsadoCentimos !== undefined ? { montoReembolsado: textoDesdeCentimos(c.montoReembolsadoCentimos) } : {}),
        actualizadoEn: ahora,
      },
    });
    return aPago(f);
  }

  async registrarEvento(e: { pagoId: string; tipo: string; estadoAnterior?: EstadoPago | null; estadoNuevo?: EstadoPago | null; detalle?: Record<string, unknown> }, ahora: Date): Promise<void> {
    await db(this.prisma).eventoPago.create({
      data: {
        id: crypto.randomUUID(),
        pagoId: e.pagoId,
        tipo: e.tipo.slice(0, 50),
        estadoAnterior: e.estadoAnterior ?? null,
        estadoNuevo: e.estadoNuevo ?? null,
        detalle: e.detalle ? (JSON.parse(JSON.stringify(e.detalle)) as Prisma.InputJsonValue) : Prisma.JsonNull,
        creadoEn: ahora,
      },
    });
  }

  async paraConciliar(estados: readonly EstadoPago[], antesDe: Date, lote: number): Promise<RegistroPago[]> {
    const filas = await db(this.prisma).pago.findMany({ where: { estado: { in: [...estados] }, actualizadoEn: { lte: antesDe } }, orderBy: { actualizadoEn: 'asc' }, take: lote });
    return filas.map(aPago);
  }

  async aprobadosConPartesSinReembolso(lote: number) {
    // Subpedidos que llegaron a estar pagados (historial PAGO_APROBADO) y luego se cancelaron o vencieron, sin reembolso
    // propio. Se excluyen los pagos con un reembolso TOTAL del mismo cobro (compensación): ya devuelve todo.
    const filas = await db(this.prisma).$queryRaw<{ pago_id: string; subpedido_id: string; subtotal: Prisma.Decimal; estado: string }[]>`
      SELECT p.id AS pago_id, s.id AS subpedido_id, s.subtotal, s.estado::text AS estado
      FROM pagos p
      JOIN subpedidos s ON s.pedido_id = p.pedido_id
      WHERE p.estado = 'APROBADO' AND p.pago_proveedor_id IS NOT NULL
        AND s.estado IN ('CANCELADO', 'EXPIRADO')
        AND EXISTS (SELECT 1 FROM historial_estados_subpedido h WHERE h.subpedido_id = s.id AND h.estado_nuevo = 'PAGO_APROBADO')
        AND NOT EXISTS (SELECT 1 FROM reembolsos_pago r WHERE r.subpedido_id = s.id)
        AND NOT EXISTS (SELECT 1 FROM reembolsos_pago r WHERE r.pago_id = p.id AND r.subpedido_id IS NULL AND r.pago_proveedor_id = p.pago_proveedor_id)
      ORDER BY p.actualizado_en ASC
      LIMIT ${lote}`;
    const porPago = new Map<string, { id: string; subtotalCentimos: number; estado: string }[]>();
    for (const f of filas) porPago.set(f.pago_id, [...(porPago.get(f.pago_id) ?? []), { id: f.subpedido_id, subtotalCentimos: centimos(f.subtotal), estado: f.estado }]);
    const pagos = await db(this.prisma).pago.findMany({ where: { id: { in: [...porPago.keys()] } } });
    return pagos.map((p) => ({ pago: aPago(p), subpedidos: porPago.get(p.id)! }));
  }

  async listar(f: { estado?: EstadoPago; limite: number; desplazamiento: number }) {
    const donde = f.estado ? { estado: f.estado } : {};
    const [filas, total] = await Promise.all([
      db(this.prisma).pago.findMany({ where: donde, orderBy: [{ creadoEn: 'desc' }, { id: 'desc' }], take: f.limite, skip: f.desplazamiento }),
      db(this.prisma).pago.count({ where: donde }),
    ]);
    return { items: filas.map(aPago), total };
  }

  async registrarNotificacion(
    n: { id: string; proveedor: string; idSolicitud: string; tipo: string | null; accion: string | null; recursoId: string | null; firmaValida: boolean; resultado: string; detalle?: string },
    ahora: Date,
  ): Promise<{ nueva: boolean }> {
    // ON CONFLICT DO NOTHING: un duplicado no aborta la transacción en curso.
    const r = await db(this.prisma).notificacionPago.createMany({
      data: [{ id: n.id, proveedor: n.proveedor, idSolicitud: n.idSolicitud, tipo: n.tipo?.slice(0, 60) ?? null, accion: n.accion, recursoId: n.recursoId, firmaValida: n.firmaValida, resultado: n.resultado, detalle: n.detalle ?? null, recibidaEn: ahora }],
      skipDuplicates: true,
    });
    return { nueva: r.count === 1 };
  }

  async cerrarNotificacion(proveedor: string, idSolicitud: string, resultado: string, detalle: string | null, ahora: Date): Promise<void> {
    await db(this.prisma).notificacionPago.update({ where: { proveedor_idSolicitud: { proveedor, idSolicitud } }, data: { resultado: resultado.slice(0, 40), detalle: detalle?.slice(0, 300) ?? null, procesadaEn: ahora } });
  }

  async solicitarReembolso(r: Omit<RegistroReembolso, 'estado' | 'reembolsoProveedorId' | 'intentos' | 'error'>, ahora: Date): Promise<{ creado: boolean }> {
    const res = await db(this.prisma).reembolsoPago.createMany({
      data: [{ id: r.id, pagoId: r.pagoId, subpedidoId: r.subpedidoId, pagoProveedorId: r.pagoProveedorId, monto: textoDesdeCentimos(r.montoCentimos), motivo: r.motivo.slice(0, 60), clave: r.clave, creadoEn: ahora, actualizadoEn: ahora }],
      skipDuplicates: true,
    });
    return { creado: res.count === 1 };
  }

  async reembolsosPendientes(lote: number, pagoId?: string): Promise<RegistroReembolso[]> {
    const filas = await db(this.prisma).reembolsoPago.findMany({ where: { estado: 'SOLICITADO', ...(pagoId ? { pagoId } : {}), intentos: { lt: 20 } }, orderBy: { creadoEn: 'asc' }, take: lote });
    return filas.map(aReembolso);
  }

  async bloquearReembolso(id: string): Promise<RegistroReembolso | null> {
    const tx = this.unidad('bloquear reembolso');
    const filas = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM reembolsos_pago WHERE id = ${id}::uuid FOR UPDATE`;
    if (filas.length === 0) return null;
    const f = await tx.reembolsoPago.findUnique({ where: { id } });
    return f ? aReembolso(f) : null;
  }

  async actualizarReembolso(id: string, c: Partial<Pick<RegistroReembolso, 'estado' | 'reembolsoProveedorId' | 'intentos' | 'error'>>, ahora: Date): Promise<void> {
    await db(this.prisma).reembolsoPago.update({ where: { id }, data: { ...c, actualizadoEn: ahora } });
  }

  async reembolsosDelPago(pagoId: string): Promise<RegistroReembolso[]> {
    const filas = await db(this.prisma).reembolsoPago.findMany({ where: { pagoId }, orderBy: { creadoEn: 'asc' } });
    return filas.map(aReembolso);
  }
}
