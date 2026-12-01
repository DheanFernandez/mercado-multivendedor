import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module.js';
import { CATALOGO_DETALLES_REPOSITORY, CATALOGO_REPOSITORY, DISPONIBILIDAD_PORT, type CatalogoDetallesRepository, type CatalogoRepository, type DisponibilidadPort } from './application/ports/catalogo.repository.js';
import { AgregarDisponibilidad, ConsultarCatalogo, ObtenerDetalleCatalogo, ObtenerDetallesCatalogo } from './application/use-cases/catalogo.use-cases.js';
import { CatalogoController } from './entry-adapters/catalogo.controller.js';
import { DisponibilidadInventarioAdapter } from './infrastructure/disponibilidad-inventario.adapter.js';
import { PrismaCatalogoRepository } from './infrastructure/prisma-catalogo.repository.js';

/**
 * Marketplace y catálogo (lectura pública). Su API pública (index.ts) la consume el carrito. Lee la disponibilidad de la
 * API pública de Inventario (spec 004, E6-B).
 */
@Module({
  imports: [InventoryModule],
  controllers: [CatalogoController],
  providers: [
    { provide: CATALOGO_REPOSITORY, useClass: PrismaCatalogoRepository },
    { provide: ConsultarCatalogo, useFactory: (r: CatalogoRepository) => new ConsultarCatalogo(r), inject: [CATALOGO_REPOSITORY] },
    { provide: ObtenerDetalleCatalogo, useFactory: (r: CatalogoRepository) => new ObtenerDetalleCatalogo(r), inject: [CATALOGO_REPOSITORY] },
    { provide: CATALOGO_DETALLES_REPOSITORY, useClass: PrismaCatalogoRepository },
    { provide: ObtenerDetallesCatalogo, useFactory: (r: CatalogoDetallesRepository) => new ObtenerDetallesCatalogo(r), inject: [CATALOGO_DETALLES_REPOSITORY] },
    { provide: DISPONIBILIDAD_PORT, useClass: DisponibilidadInventarioAdapter },
    { provide: AgregarDisponibilidad, useFactory: (d: DisponibilidadPort) => new AgregarDisponibilidad(d), inject: [DISPONIBILIDAD_PORT] },
  ],
  exports: [ObtenerDetalleCatalogo, ObtenerDetallesCatalogo],
})
export class CatalogModule {}
