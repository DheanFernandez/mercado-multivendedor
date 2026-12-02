/** Modelo de lectura del catálogo: solo productos PUBLICADOS de puestos y categorías activos. */
export interface ProductoCatalogo {
  id: string;
  nombre: string;
  descripcion: string | null;
  /** Importe en soles con dos decimales, p. ej. "12.50". */
  precio: string;
  unidadVenta: string;
  presentacion: string | null;
  categoria: { id: string; nombre: string; slug: string };
  puesto: { id: string; codigo: string; nombre: string };
  imagenes: { ruta: string; textoAlternativo: string | null; orden: number; ilustrativa?: boolean }[];
}

export type OrdenCatalogo = 'recientes' | 'precio_asc' | 'precio_desc' | 'nombre';

export interface FiltroCatalogo {
  /** Solo productos con una promoción activa y sin vencer. */
  soloOfertas?: boolean;
  texto?: string;
  categoriaId?: string;
  puestoId?: string;
  /** Céntimos. */
  precioMinCentimos?: number;
  precioMaxCentimos?: number;
  orden: OrdenCatalogo;
  limite: number;
  desplazamiento: number;
}

export interface CatalogoRepository {
  buscar(filtro: FiltroCatalogo): Promise<{ items: ProductoCatalogo[]; total: number }>;
  detalle(id: string): Promise<ProductoCatalogo | null>;
}

export const CATALOGO_REPOSITORY = Symbol('CATALOGO_REPOSITORY');

/**
 * Puerto hacia Inventario (spec 004, E6-B): unidades disponibles por producto. El catálogo solo publica si hay alguna
 * (`disponible`), nunca la cantidad.
 */
export interface DisponibilidadPort {
  disponibles(productoIds: readonly string[]): Promise<Map<string, number>>;
}

export const DISPONIBILIDAD_PORT = Symbol('DISPONIBILIDAD_PORT');

/**
 * Promoción vigente que ve el público. PRECIO_OFERTA: precio rebajado. REGALO: al comprar `compraMinima` se entrega `cantidadRegalo`
 * del producto `beneficio`. DESCUENTO_OTRO: al comprar `compraMinima`, `beneficio` lleva `porcentajeDescuento` %.
 */
export interface OfertaPublica {
  tipo: 'PRECIO_OFERTA' | 'REGALO' | 'DESCUENTO_OTRO';
  /** Importe en soles con dos decimales («6.90»). */
  precioOferta?: string;
  porcentajeAhorro?: number;
  compraMinima?: number;
  cantidadRegalo?: number;
  porcentajeDescuento?: number;
  beneficio?: { productoId: string; nombre: string; unidadVenta: string };
  vigenteHasta: Date | null;
}

/** Producto del catálogo público con su disponibilidad y su promoción (campos opcionales: faltan si no se pudieron consultar). */
export type ProductoCatalogoPublico = ProductoCatalogo & { disponible?: boolean; oferta?: OfertaPublica };

/** Puerto hacia Promociones: promociones vigentes de varios productos, dado su precio actual. */
export interface OfertasPort {
  vigentesDe(productos: readonly { id: string; precioCentimos: number }[]): Promise<Map<string, OfertaPublica>>;
}

export const OFERTAS_PORT = Symbol('OFERTAS_PORT');

/**
 * Lectura en lote por identificadores. Es un puerto APARTE de `CatalogoRepository` (segregación de interfaces): lo usa
 * Carrito para convertir el carrito en pedido y así no cambia la interfaz que ya implementan las pruebas existentes.
 */
export interface CatalogoDetallesRepository {
  /** Los productos que el catálogo expone entre `ids` (publicados, con categoría, puesto y comerciante activos); omite el resto. */
  detalles(ids: string[]): Promise<ProductoCatalogo[]>;
}

export const CATALOGO_DETALLES_REPOSITORY = Symbol('CATALOGO_DETALLES_REPOSITORY');
