import { Body, Controller, Delete, Get, Inject, Param, Put } from '@nestjs/common';
import type { Actor } from '../../../shared/domain/actor.js';
import { ActorRequerido } from '../../../shared/http/actor.js';
import { Precio } from '../../../shared/domain/precio.js';
import { vigente } from '../domain/aplicar-promociones.js';
import type { PromocionGuardada } from '../application/ports/ports.js';
import { GuardarPromocion, ListarMisPromociones, ObtenerPromocionDeProducto, PromocionNoEncontradaError, QuitarPromocion } from '../application/use-cases/promociones.use-cases.js';

const soles = (c: number | null) => (c === null ? null : Precio.desdeCentimos(c).toString());

/** Vista para el comerciante: lo que configuró y si hoy está vigente (no vencida). */
export const vistaPromocion = (p: PromocionGuardada) => ({
  id: p.id,
  productoId: p.productoId,
  productoNombre: p.productoNombre,
  tipo: p.tipo,
  precioOferta: soles(p.precioOfertaCentimos),
  compraMinima: p.compraMinima,
  productoBeneficio: p.productoBeneficio,
  cantidadRegalo: p.cantidadRegalo,
  porcentajeDescuento: p.porcentajeDescuento,
  vigenteHasta: p.vigenteHasta,
  activa: p.activa,
  vigente: p.activa && vigente(p, new Date()),
  actualizadoEn: p.actualizadoEn,
});

/** Promociones del comerciante: precio de oferta, regalo por compra y descuento en otro producto. Solo el titular escribe. */
@Controller('api/v1')
export class PromocionesController {
  constructor(
    @Inject(GuardarPromocion) private readonly guardar: GuardarPromocion,
    @Inject(QuitarPromocion) private readonly quitar: QuitarPromocion,
    @Inject(ObtenerPromocionDeProducto) private readonly obtener: ObtenerPromocionDeProducto,
    @Inject(ListarMisPromociones) private readonly listar: ListarMisPromociones,
  ) {}

  @Get('promociones')
  async mias(@ActorRequerido() actor: Actor) {
    return (await this.listar.ejecutar(actor)).map(vistaPromocion);
  }

  @Get('productos/:productoId/promocion')
  async deProducto(@Param('productoId') productoId: string, @ActorRequerido() actor: Actor) {
    const p = await this.obtener.ejecutar(productoId, actor);
    if (!p) throw new PromocionNoEncontradaError(); // 404: un cuerpo vacío no es JSON válido
    return vistaPromocion(p);
  }

  @Put('productos/:productoId/promocion')
  async poner(@Param('productoId') productoId: string, @Body() cuerpo: Record<string, unknown>, @ActorRequerido() actor: Actor) {
    return vistaPromocion(await this.guardar.ejecutar(productoId, cuerpo, actor));
  }

  @Delete('productos/:productoId/promocion')
  async retirar(@Param('productoId') productoId: string, @ActorRequerido() actor: Actor) {
    await this.quitar.ejecutar(productoId, actor);
    return { productoId, promocion: null };
  }
}
