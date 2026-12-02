import type { PromocionValidada, ProductoDePromocion } from '../../domain/promocion.js';
import type { PromocionVigente, TipoPromocion } from '../../domain/aplicar-promociones.js';

/** Promoción guardada, tal como la ve su comerciante. */
export interface PromocionGuardada {
  id: string;
  productoId: string;
  productoNombre: string;
  puestoId: string;
  tipo: TipoPromocion;
  precioOfertaCentimos: number | null;
  compraMinima: number | null;
  productoBeneficio: { id: string; nombre: string; unidadVenta: string } | null;
  cantidadRegalo: number | null;
  porcentajeDescuento: number | null;
  activa: boolean;
  vigenteHasta: Date | null;
  actualizadoEn: Date;
}

export interface PromocionRepository {
  /** Crea o reemplaza la promoción del producto (una por producto). */
  guardar(c: { productoId: string; puestoId: string; datos: PromocionValidada }): Promise<void>;
  /** false si el producto no tenía promoción. */
  quitar(productoId: string): Promise<boolean>;
  obtener(productoId: string): Promise<PromocionGuardada | null>;
  listarDePuestos(puestoIds: readonly string[] | null): Promise<PromocionGuardada[]>;
  /**
   * Promociones activas y sin vencer de esos productos, con los datos del producto beneficiado. Lee por la transacción de la
   * unidad de trabajo si la hay (el pedido y el carrito calculan con lo mismo).
   */
  vigentes(productoIds: readonly string[], ahora: Date): Promise<PromocionVigente[]>;
}

/** Puerto hacia Productos y Comerciantes: producto, puesto y titular. */
export interface ProductoPromocionPort {
  producto(productoId: string): Promise<(ProductoDePromocion & { usuarioIdTitular: string }) | null>;
  idsPuestoDeTitular(usuarioId: string): Promise<string[]>;
}

export const PROMOCION_REPOSITORY = Symbol('PROMOCION_REPOSITORY');
export const PRODUCTO_PROMOCION_PORT = Symbol('PRODUCTO_PROMOCION_PORT');
