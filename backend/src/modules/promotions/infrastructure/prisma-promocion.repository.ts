import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { cantidadDesdeColumna, textoCanonico } from '../../../shared/domain/cantidad.js';
import { Precio } from '../../../shared/domain/precio.js';
import { PrismaService } from '../../../shared/infrastructure/prisma/prisma.service.js';
import { db } from '../../../shared/infrastructure/prisma/unidad-de-trabajo.js';
import type { PromocionVigente } from '../domain/aplicar-promociones.js';
import type { PromocionGuardada, PromocionRepository } from '../application/ports/ports.js';
import type { PromocionValidada } from '../domain/promocion.js';

const centimos = (d: { toFixed(n: number): string } | null) => (d === null ? null : Precio.desde(d.toFixed(2)).centimos);
const cant = (d: { toString(): string } | null) => (d === null ? null : cantidadDesdeColumna(d));

type Fila = Prisma.PromocionGetPayload<{ include: { producto: { select: { nombre: true } } } }>;

/** Promociones sobre PostgreSQL. Las lecturas de `vigentes` participan de la transacción de la unidad de trabajo si la hay. */
@Injectable()
export class PrismaPromocionRepository implements PromocionRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async guardar(c: { productoId: string; puestoId: string; datos: PromocionValidada }): Promise<void> {
    const d = c.datos;
    // Se escriben SIEMPRE todos los campos: al cambiar de tipo no queda ningún dato del tipo anterior.
    const campos = {
      tipo: d.tipo,
      precioOferta: d.precioOfertaCentimos === null ? null : Precio.desdeCentimos(d.precioOfertaCentimos).toString(),
      compraMinima: d.compraMinima === null ? null : textoCanonico(d.compraMinima),
      productoBeneficioId: d.productoBeneficioId,
      cantidadRegalo: d.cantidadRegalo === null ? null : textoCanonico(d.cantidadRegalo),
      porcentajeDescuento: d.porcentajeDescuento,
      vigenteHasta: d.vigenteHasta,
      activa: true,
    };
    await this.prisma.promocion.upsert({
      where: { productoId: c.productoId },
      create: { productoId: c.productoId, puestoId: c.puestoId, ...campos },
      update: { ...campos, actualizadoEn: new Date() },
    });
  }

  async quitar(productoId: string): Promise<boolean> {
    const r = await this.prisma.promocion.deleteMany({ where: { productoId } });
    return r.count > 0;
  }

  private async aGuardadas(filas: Fila[]): Promise<PromocionGuardada[]> {
    const ids = [...new Set(filas.map((f) => f.productoBeneficioId).filter((x): x is string => x !== null))];
    const beneficios = new Map((await this.prisma.producto.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true, unidadVenta: true } })).map((p) => [p.id, p]));
    return filas.map((f) => ({
      id: f.id,
      productoId: f.productoId,
      productoNombre: f.producto.nombre,
      puestoId: f.puestoId,
      tipo: f.tipo,
      precioOfertaCentimos: centimos(f.precioOferta),
      compraMinima: cant(f.compraMinima),
      productoBeneficio: f.productoBeneficioId ? { id: f.productoBeneficioId, nombre: beneficios.get(f.productoBeneficioId)?.nombre ?? '', unidadVenta: beneficios.get(f.productoBeneficioId)?.unidadVenta ?? 'UNIDAD' } : null,
      cantidadRegalo: cant(f.cantidadRegalo),
      porcentajeDescuento: f.porcentajeDescuento,
      activa: f.activa,
      vigenteHasta: f.vigenteHasta,
      actualizadoEn: f.actualizadoEn,
    }));
  }

  async obtener(productoId: string): Promise<PromocionGuardada | null> {
    const f = await this.prisma.promocion.findUnique({ where: { productoId }, include: { producto: { select: { nombre: true } } } });
    return f ? (await this.aGuardadas([f]))[0]! : null;
  }

  async listarDePuestos(puestoIds: readonly string[] | null): Promise<PromocionGuardada[]> {
    const filas = await this.prisma.promocion.findMany({
      where: puestoIds === null ? {} : { puestoId: { in: [...puestoIds] } },
      include: { producto: { select: { nombre: true } } },
      orderBy: [{ actualizadoEn: 'desc' }, { id: 'asc' }],
      take: 200,
    });
    return this.aGuardadas(filas);
  }

  async vigentes(productoIds: readonly string[], ahora: Date): Promise<PromocionVigente[]> {
    const cliente = db(this.prisma);
    const filas = await cliente.promocion.findMany({
      where: { productoId: { in: [...productoIds] }, activa: true, OR: [{ vigenteHasta: null }, { vigenteHasta: { gt: ahora } }] },
      include: { producto: { select: { nombre: true } } },
    });
    if (filas.length === 0) return [];
    const idsBeneficio = [...new Set(filas.map((f) => f.productoBeneficioId).filter((x): x is string => x !== null))];
    // El producto beneficiado debe estar publicado para poder regalarse o rebajarse.
    const beneficios = new Map(
      (await cliente.producto.findMany({ where: { id: { in: idsBeneficio }, estado: 'PUBLICADO' }, select: { id: true, nombre: true, unidadVenta: true, presentacion: true, precio: true } })).map((p) => [p.id, p]),
    );
    const salida: PromocionVigente[] = [];
    for (const f of filas) {
      const b = f.productoBeneficioId ? beneficios.get(f.productoBeneficioId) : null;
      if (f.tipo !== 'PRECIO_OFERTA' && !b) continue;
      salida.push({
        id: f.id,
        productoId: f.productoId,
        productoNombre: f.producto.nombre,
        puestoId: f.puestoId,
        tipo: f.tipo,
        precioOfertaCentimos: centimos(f.precioOferta),
        compraMinima: cant(f.compraMinima),
        beneficio: b ? { productoId: b.id, nombre: b.nombre, unidadVenta: b.unidadVenta, presentacion: b.presentacion, precioCentimos: Precio.desde(b.precio.toFixed(2)).centimos } : null,
        cantidadRegalo: cant(f.cantidadRegalo),
        porcentajeDescuento: f.porcentajeDescuento,
        vigenteHasta: f.vigenteHasta,
      });
    }
    return salida;
  }
}
