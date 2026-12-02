import { ErrorDeValidacion, ErrorNoEncontrado } from '../../../../shared/domain/errors.js';
import { Precio } from '../../../../shared/domain/precio.js';
import { esUuid, paginar, type Pagina } from '../../../../shared/application/paginacion.js';
import type { CatalogoDetallesRepository, CatalogoRepository, DisponibilidadPort, OfertaPublica, OfertasPort, OrdenCatalogo, ProductoCatalogo, ProductoCatalogoPublico } from '../ports/catalogo.repository.js';

const ORDENES: OrdenCatalogo[] = ['recientes', 'precio_asc', 'precio_desc', 'nombre'];

export interface ConsultaCatalogo {
  q?: string;
  categoriaId?: string;
  puestoId?: string;
  precioMin?: unknown;
  precioMax?: unknown;
  orden?: string;
  /** «true»: solo productos con promoción vigente. */
  enOferta?: unknown;
  pagina?: number;
  limite?: number;
}

/** RF16–RF18, HU01–HU02. Consulta pública y paginada de productos publicados. */
export class ConsultarCatalogo {
  constructor(private readonly catalogo: CatalogoRepository) {}

  async ejecutar(c: ConsultaCatalogo = {}): Promise<Pagina<ProductoCatalogo>> {
    const { pagina, limite, desplazamiento } = paginar(c.pagina, c.limite, 50);
    const texto = typeof c.q === 'string' ? c.q.trim() : undefined;
    if (c.q !== undefined && typeof c.q !== 'string') throw new ErrorDeValidacion('El texto de búsqueda no es válido.');
    if (texto && texto.length > 100) throw new ErrorDeValidacion('El texto de búsqueda no puede superar 100 caracteres.');
    if (c.categoriaId !== undefined && !esUuid(c.categoriaId)) throw new ErrorDeValidacion('La categoría no es válida.');
    if (c.puestoId !== undefined && !esUuid(c.puestoId)) throw new ErrorDeValidacion('El puesto no es válido.');
    const orden = (c.orden ?? 'recientes') as OrdenCatalogo;
    if (!ORDENES.includes(orden)) throw new ErrorDeValidacion(`El orden debe ser uno de: ${ORDENES.join(', ')}.`);

    const min = c.precioMin === undefined || c.precioMin === '' ? undefined : Precio.desde(c.precioMin).centimos;
    const max = c.precioMax === undefined || c.precioMax === '' ? undefined : Precio.desde(c.precioMax).centimos;
    if (min !== undefined && max !== undefined && min > max) throw new ErrorDeValidacion('El precio mínimo no puede superar al máximo.');

    const { items, total } = await this.catalogo.buscar({
      texto: texto || undefined,
      categoriaId: c.categoriaId,
      puestoId: c.puestoId,
      precioMinCentimos: min,
      precioMaxCentimos: max,
      soloOfertas: c.enOferta === true || c.enOferta === 'true' || c.enOferta === '1',
      orden,
      limite,
      desplazamiento,
    });
    return { datos: items, pagina, limite, total, totalPaginas: Math.ceil(total / limite) };
  }
}

export class CatalogoProductoNoEncontradoError extends ErrorNoEncontrado {
  constructor() {
    super('Producto no encontrado.');
  }
}

/** RF19, HU03. Un producto no publicado (o de un puesto/categoría inactivos) se trata como inexistente. */
export class ObtenerDetalleCatalogo {
  constructor(private readonly catalogo: CatalogoRepository) {}

  async ejecutar(id: string): Promise<ProductoCatalogo> {
    if (!esUuid(id)) throw new CatalogoProductoNoEncontradoError();
    const producto = await this.catalogo.detalle(id);
    if (!producto) throw new CatalogoProductoNoEncontradoError();
    return producto;
  }
}

/**
 * Spec 004, E6-B: añade `disponible` (hay al menos una unidad disponible según Inventario) a los productos del catálogo
 * público. Nunca expone cantidades. Si la consulta falla, devuelve los productos sin el campo: no se inventa un valor.
 */
export class AgregarDisponibilidad {
  constructor(private readonly disponibilidad: DisponibilidadPort) {}

  async ejecutar(productos: ProductoCatalogo[]): Promise<ProductoCatalogoPublico[]> {
    if (productos.length === 0) return [];
    let unidades: Map<string, number>;
    try {
      unidades = await this.disponibilidad.disponibles(productos.map((p) => p.id));
    } catch {
      return productos;
    }
    return productos.map((p) => ({ ...p, disponible: (unidades.get(p.id) ?? 0) > 0 }));
  }
}

/**
 * Añade la promoción vigente (precio de oferta, regalo o descuento en otro producto) a los productos públicos. Si la consulta
 * falla, devuelve los productos sin el campo: nunca se inventa una oferta.
 */
export class AgregarOfertas {
  constructor(private readonly ofertas: OfertasPort) {}

  async ejecutar<T extends ProductoCatalogo>(productos: T[]): Promise<(T & { oferta?: OfertaPublica })[]> {
    if (productos.length === 0) return [];
    try {
      const mapa = await this.ofertas.vigentesDe(productos.map((p) => ({ id: p.id, precioCentimos: Precio.desde(p.precio).centimos })));
      return productos.map((p) => (mapa.has(p.id) ? { ...p, oferta: mapa.get(p.id)! } : p));
    } catch {
      return productos;
    }
  }
}

/** Máximo de identificadores distintos por consulta en lote (igual al máximo de productos de un carrito). */
export const MAX_IDS_DETALLES = 50;

/**
 * RF19 en lote (API pública del módulo para Carrito): devuelve, por identificador, los productos que el catálogo expone entre
 * los pedidos; los no publicados o de puestos o categorías inactivos, y los inexistentes, simplemente no aparecen.
 * Una sola llamada al repositorio, y por la transacción activa si el llamador está en una unidad de trabajo.
 */
export class ObtenerDetallesCatalogo {
  constructor(private readonly catalogo: CatalogoDetallesRepository) {}

  async ejecutar(ids: unknown): Promise<Map<string, ProductoCatalogo>> {
    if (!Array.isArray(ids)) throw new ErrorDeValidacion('Los productos deben indicarse como una lista.');
    const unicos = [...new Set<unknown>(ids)];
    if (!unicos.every((i): i is string => esUuid(i))) throw new ErrorDeValidacion('Algún producto no es válido.');
    if (unicos.length > MAX_IDS_DETALLES) throw new ErrorDeValidacion(`Se admiten como máximo ${MAX_IDS_DETALLES} productos distintos por consulta.`);
    if (unicos.length === 0) return new Map();
    const filas = await this.catalogo.detalles(unicos);
    return new Map(filas.map((p) => [p.id, p]));
  }
}
