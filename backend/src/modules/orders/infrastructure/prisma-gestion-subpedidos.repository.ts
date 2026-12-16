import { Inject, Injectable } from '@nestjs/common';
import type { EstadoPedidoPuesto, Prisma } from '../../../generated/prisma/client.js';
import { UnidadDeTrabajoRequeridaError } from '../../../shared/domain/unidad-de-trabajo.error.js';
import { type ClienteTransaccional, transaccionVigente } from '../../../shared/infrastructure/prisma/contexto-transaccional.js';
import { PrismaService } from '../../../shared/infrastructure/prisma/prisma.service.js';
import { db } from '../../../shared/infrastructure/prisma/unidad-de-trabajo.js';
import type { FiltroSubpedidos, GestionSubpedidosRepository, SubpedidoConPedido } from '../application/ports/gestion.ports.js';
import type { EstadoSubpedido } from '../domain/estado-subpedido.js';
import type { EntradaHistorial } from '../domain/subpedido.entity.js';
import { INCLUIR, aPedido } from './prisma-pedido.repository.js';

/** Estados que PUEDEN pasar a EXPIRADO (PAGO_APROBADO no: si se incluyera, ocuparía el lote sin poder expirar nunca). */
const EXPIRABLES: EstadoPedidoPuesto[] = ['ESPERANDO_PAGO', 'EN_PREPARACION', 'LISTO_PARA_RETIRO'];

/**
 * Gestión de subpedidos sobre PostgreSQL. El pedido se reconstituye completo (el agregado valida importes e historial)
 * y se devuelve SOLO el subpedido pedido: un puesto nunca recibe la parte de otro. Escrituras solo dentro de una unidad.
 */
@Injectable()
export class PrismaGestionSubpedidosRepository implements GestionSubpedidosRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private unidad(operacion: string): ClienteTransaccional {
    const tx = transaccionVigente();
    if (!tx) throw new UnidadDeTrabajoRequeridaError(operacion);
    return tx;
  }

  async puestoDe(subpedidoId: string): Promise<string | null> {
    const f = await db(this.prisma).subpedido.findUnique({ where: { id: subpedidoId }, select: { puestoId: true } });
    return f?.puestoId ?? null;
  }

  async bloquear(subpedidoId: string): Promise<SubpedidoConPedido | null> {
    const tx = this.unidad('bloquear');
    const filas = await tx.$queryRaw<{ pedido_id: string }[]>`SELECT pedido_id FROM subpedidos WHERE id = ${subpedidoId}::uuid FOR UPDATE`;
    if (filas.length === 0) return null;
    const f = await tx.pedido.findUnique({ where: { id: filas[0]!.pedido_id }, include: INCLUIR });
    if (!f) return null;
    const pedido = aPedido(f);
    const subpedido = pedido.subpedidos.find((s) => s.id === subpedidoId);
    return subpedido ? { pedido, subpedido } : null;
  }

  async guardarEstado(subpedidoId: string, estado: EstadoSubpedido, e: EntradaHistorial): Promise<void> {
    const tx = this.unidad('guardarEstado');
    // El trigger `subpedidos_solo_estado` impide cambiar cualquier otra columna.
    await tx.subpedido.update({ where: { id: subpedidoId }, data: { estado, actualizadoEn: e.creadoEn } });
    await tx.historialEstadoSubpedido.create({
      data: { subpedidoId, estadoAnterior: e.estadoAnterior, estadoNuevo: e.estadoNuevo, origen: e.origen, actorId: e.actorId, creadoEn: e.creadoEn },
    });
  }

  async listar(f: FiltroSubpedidos): Promise<{ items: SubpedidoConPedido[]; total: number }> {
    const c = db(this.prisma);
    const donde: Prisma.SubpedidoWhereInput = {
      ...(f.puestoIds ? { puestoId: { in: f.puestoIds } } : {}),
      ...(f.estados ? { estado: { in: f.estados } } : {}),
    };
    const [filas, total] = await Promise.all([
      c.subpedido.findMany({
        where: donde,
        select: { id: true, pedido: { include: INCLUIR } },
        orderBy: [{ creadoEn: f.orden === 'antiguos' ? 'asc' : 'desc' }, { id: 'asc' }],
        take: f.limite,
        skip: f.desplazamiento,
      }),
      c.subpedido.count({ where: donde }),
    ]);
    const items = filas.map((fila) => {
      const pedido = aPedido(fila.pedido);
      return { pedido, subpedido: pedido.subpedidos.find((s) => s.id === fila.id)! };
    });
    return { items, total };
  }

  async vencidos(ahora: Date, lote: number): Promise<string[]> {
    const filas = await db(this.prisma).subpedido.findMany({
      where: { estado: { in: EXPIRABLES }, pedido: { reservaVenceEn: { lte: ahora } } },
      select: { id: true },
      orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }],
      take: lote,
    });
    return filas.map((x) => x.id);
  }
}
