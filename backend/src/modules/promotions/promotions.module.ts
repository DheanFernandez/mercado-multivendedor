import { Module } from '@nestjs/common';
import { MerchantsModule } from '../merchants/merchants.module.js';
import { ProductsModule } from '../products/products.module.js';
import { PROMOCION_REPOSITORY, PRODUCTO_PROMOCION_PORT, type ProductoPromocionPort, type PromocionRepository } from './application/ports/ports.js';
import { GuardarPromocion, ListarMisPromociones, ObtenerPromocionDeProducto, ObtenerPromocionesVigentes, QuitarPromocion } from './application/use-cases/promociones.use-cases.js';
import { PromocionesController } from './entry-adapters/promociones.controller.js';
import { PrismaPromocionRepository } from './infrastructure/prisma-promocion.repository.js';
import { ProductoPromocionAdapter } from './infrastructure/producto-promocion.adapter.js';

type Repo = PromocionRepository;
type Prod = ProductoPromocionPort;

/** Raíz de composición del módulo Promociones. Exporta `ObtenerPromocionesVigentes` para el catálogo y el carrito. */
@Module({
  imports: [MerchantsModule, ProductsModule],
  controllers: [PromocionesController],
  providers: [
    { provide: PROMOCION_REPOSITORY, useClass: PrismaPromocionRepository },
    { provide: PRODUCTO_PROMOCION_PORT, useClass: ProductoPromocionAdapter },
    { provide: GuardarPromocion, useFactory: (r: Repo, p: Prod) => new GuardarPromocion(r, p), inject: [PROMOCION_REPOSITORY, PRODUCTO_PROMOCION_PORT] },
    { provide: QuitarPromocion, useFactory: (r: Repo, p: Prod) => new QuitarPromocion(r, p), inject: [PROMOCION_REPOSITORY, PRODUCTO_PROMOCION_PORT] },
    { provide: ObtenerPromocionDeProducto, useFactory: (r: Repo, p: Prod) => new ObtenerPromocionDeProducto(r, p), inject: [PROMOCION_REPOSITORY, PRODUCTO_PROMOCION_PORT] },
    { provide: ListarMisPromociones, useFactory: (r: Repo, p: Prod) => new ListarMisPromociones(r, p), inject: [PROMOCION_REPOSITORY, PRODUCTO_PROMOCION_PORT] },
    { provide: ObtenerPromocionesVigentes, useFactory: (r: Repo) => new ObtenerPromocionesVigentes(r), inject: [PROMOCION_REPOSITORY] },
  ],
  exports: [ObtenerPromocionesVigentes],
})
export class PromotionsModule {}
