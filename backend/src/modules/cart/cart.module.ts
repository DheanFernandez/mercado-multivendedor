import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { PromotionsModule } from '../promotions/promotions.module.js';
import {
  CARRITO_REPOSITORY,
  DISPONIBILIDAD_PORT,
  PRODUCTO_VENDIBLE_PORT,
  PRODUCTOS_VENDIBLES_LOTE_PORT,
  PROMOCIONES_CARRITO_PORT,
  type CarritoRepository,
  type DisponibilidadPort,
  type ProductoVendiblePort,
  type ProductosVendiblesLotePort,
  type PromocionesCarritoPort,
} from './application/ports/ports.js';
import {
  ActualizarCantidadCarrito,
  AgregarAlCarrito,
  ConsultarCarrito,
  QuitarDelCarrito,
  VaciarCarrito,
  type DependenciasCarrito,
} from './application/use-cases/carrito.use-cases.js';
import { ObtenerCarritoParaPedido, VaciarCarritoDelPedido } from './application/use-cases/pedido.use-cases.js';
import { CarritoController } from './entry-adapters/carrito.controller.js';
import { DisponibilidadAdapter, ProductosVendiblesLoteAdapter, ProductoVendibleAdapter, PromocionesCarritoAdapter } from './infrastructure/adaptadores.js';
import { PrismaCarritoRepository } from './infrastructure/prisma-carrito.repository.js';

const deps = (carrito: CarritoRepository, productos: ProductoVendiblePort, inventario: DisponibilidadPort, promociones: PromocionesCarritoPort): DependenciasCarrito => ({ carrito, productos, inventario, promociones });
const INYECTAR = [CARRITO_REPOSITORY, PRODUCTO_VENDIBLE_PORT, DISPONIBILIDAD_PORT, PROMOCIONES_CARRITO_PORT];

/** Raíz de composición del módulo Carrito multivendedor. Usa Catálogo e Inventario solo por su API pública. */
@Module({
  imports: [CatalogModule, InventoryModule, PromotionsModule],
  controllers: [CarritoController],
  exports: [ObtenerCarritoParaPedido, VaciarCarritoDelPedido],
  providers: [
    { provide: CARRITO_REPOSITORY, useClass: PrismaCarritoRepository },
    { provide: PRODUCTO_VENDIBLE_PORT, useClass: ProductoVendibleAdapter },
    { provide: DISPONIBILIDAD_PORT, useClass: DisponibilidadAdapter },
    { provide: PRODUCTOS_VENDIBLES_LOTE_PORT, useClass: ProductosVendiblesLoteAdapter },
    { provide: PROMOCIONES_CARRITO_PORT, useClass: PromocionesCarritoAdapter },
    {
      provide: ObtenerCarritoParaPedido,
      useFactory: (c: CarritoRepository, l: ProductosVendiblesLotePort, p: PromocionesCarritoPort, i: DisponibilidadPort) => new ObtenerCarritoParaPedido(c, l, p, i),
      inject: [CARRITO_REPOSITORY, PRODUCTOS_VENDIBLES_LOTE_PORT, PROMOCIONES_CARRITO_PORT, DISPONIBILIDAD_PORT],
    },
    { provide: VaciarCarritoDelPedido, useFactory: (c: CarritoRepository) => new VaciarCarritoDelPedido(c), inject: [CARRITO_REPOSITORY] },
    { provide: ConsultarCarrito, useFactory: (c: CarritoRepository, p: ProductoVendiblePort, i: DisponibilidadPort, r: PromocionesCarritoPort) => new ConsultarCarrito(deps(c, p, i, r)), inject: INYECTAR },
    {
      provide: AgregarAlCarrito,
      useFactory: (c: CarritoRepository, p: ProductoVendiblePort, i: DisponibilidadPort, r: PromocionesCarritoPort, q: ConsultarCarrito) => new AgregarAlCarrito(deps(c, p, i, r), q),
      inject: [...INYECTAR, ConsultarCarrito],
    },
    {
      provide: ActualizarCantidadCarrito,
      useFactory: (c: CarritoRepository, p: ProductoVendiblePort, i: DisponibilidadPort, r: PromocionesCarritoPort, q: ConsultarCarrito) => new ActualizarCantidadCarrito(deps(c, p, i, r), q),
      inject: [...INYECTAR, ConsultarCarrito],
    },
    {
      provide: QuitarDelCarrito,
      useFactory: (c: CarritoRepository, p: ProductoVendiblePort, i: DisponibilidadPort, r: PromocionesCarritoPort, q: ConsultarCarrito) => new QuitarDelCarrito(deps(c, p, i, r), q),
      inject: [...INYECTAR, ConsultarCarrito],
    },
    { provide: VaciarCarrito, useFactory: (c: CarritoRepository, p: ProductoVendiblePort, i: DisponibilidadPort, r: PromocionesCarritoPort) => new VaciarCarrito(deps(c, p, i, r)), inject: INYECTAR },
  ],
})
export class CartModule {}
