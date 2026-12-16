import { esUuid } from '../../../../shared/application/paginacion.js';
import { ErrorDeValidacion } from '../../../../shared/domain/errors.js';
import { aplicarPromociones } from '../../../promotions/index.js';
import type { CarritoRepository, DisponibilidadPort, ProductosVendiblesLotePort, PromocionesCarritoPort } from '../ports/ports.js';

/** Línea del carrito tal como la necesita Pedidos. Si el producto ya no es comprable, los datos de catálogo son `null`. */
export interface LineaParaPedido {
  productoId: string;
  puesto: { id: string; codigo: string; nombre: string } | null;
  nombre: string | null;
  unidadVenta: string | null;
  presentacion: string | null;
  cantidad: number;
  /** Céntimos, YA con la promoción aplicada; null si no es comprable. */
  precioUnitarioCentimos: number | null;
  /** Precio antes de la promoción (null si no hubo). */
  precioListaCentimos: number | null;
  promocion: string | null;
  /** Línea entregada sin costo por una promoción (precio 0). */
  esRegalo: boolean;
  comprable: boolean;
}

export interface CarritoParaPedido {
  /** `null` si el cliente aún no tiene carrito; no se expone por HTTP. */
  carritoId: string | null;
  /** Orden estable por producto; `[]` si está vacío. */
  lineas: LineaParaPedido[];
}

function exigirCliente(id: unknown): string {
  if (!esUuid(id)) throw new ErrorDeValidacion('El cliente no es válido.');
  return id;
}

/**
 * Lectura AUTORITATIVA del carrito para crear un pedido (Q4, FR-027). Exige una unidad de trabajo vigente: bloquea el
 * carrito y sus ítems (las ediciones concurrentes esperan) y lee el catálogo en lote por la misma conexión.
 */
export class ObtenerCarritoParaPedido {
  constructor(
    private readonly carrito: CarritoRepository,
    private readonly productos: ProductosVendiblesLotePort,
    private readonly promociones?: PromocionesCarritoPort,
    private readonly inventario?: DisponibilidadPort,
  ) {}

  async ejecutar(clienteId: unknown): Promise<CarritoParaPedido> {
    const usuarioId = exigirCliente(clienteId);
    const { carritoId, items } = await this.carrito.bloquearYListar(usuarioId);
    if (items.length === 0) return { carritoId, lineas: [] };
    const vendibles = await this.productos.obtener(items.map((i) => i.productoId));
    const lineas = [...items]
      .sort((a, b) => (a.productoId < b.productoId ? -1 : a.productoId > b.productoId ? 1 : 0))
      .map((i): LineaParaPedido => {
        const p = vendibles.get(i.productoId);
        return p
          ? { productoId: i.productoId, puesto: p.puesto, nombre: p.nombre, unidadVenta: p.unidadVenta, presentacion: p.presentacion, cantidad: i.cantidad, precioUnitarioCentimos: p.precioCentimos, precioListaCentimos: null, promocion: null, esRegalo: false, comprable: true }
          : { productoId: i.productoId, puesto: null, nombre: null, unidadVenta: null, presentacion: null, cantidad: i.cantidad, precioUnitarioCentimos: null, precioListaCentimos: null, promocion: null, esRegalo: false, comprable: false };
      });
    return { carritoId, lineas: await this.conPromociones(lineas) };
  }

  /**
   * Aplica las promociones con la MISMA función pura que el carrito mostrado (el cliente paga lo que vio). Las promociones y la
   * disponibilidad del regalo se leen por la transacción de la unidad. Un regalo se limita a lo disponible: se entrega menos, no falla.
   */
  private async conPromociones(lineas: LineaParaPedido[]): Promise<LineaParaPedido[]> {
    const comprables = lineas.filter((l) => l.comprable && l.puesto !== null);
    if (!this.promociones || comprables.length === 0) return lineas;
    const promos = await this.promociones.vigentes(comprables.map((l) => l.productoId));
    if (promos.length === 0) return lineas;
    const idsRegalo = [...new Set(promos.filter((p) => p.tipo === 'REGALO' && p.beneficio).map((p) => p.beneficio!.productoId))];
    const disponibles = this.inventario?.disponiblesEnUnidad && idsRegalo.length > 0 ? await this.inventario.disponiblesEnUnidad(idsRegalo) : null;
    const r = aplicarPromociones(
      comprables.map((l) => ({ productoId: l.productoId, puestoId: l.puesto!.id, cantidad: l.cantidad, unidadVenta: l.unidadVenta!, precioListaCentimos: l.precioUnitarioCentimos! })),
      promos,
      disponibles ? (id) => disponibles.get(id) ?? 0 : undefined,
    );
    const porProducto = new Map(r.lineas.map((x) => [x.productoId, x]));
    const resultado = lineas.map((l): LineaParaPedido => {
      const x = porProducto.get(l.productoId);
      return x && x.promocion !== null ? { ...l, precioUnitarioCentimos: x.precioUnitarioCentimos, precioListaCentimos: x.precioListaCentimos, promocion: x.promocion } : l;
    });
    for (const g of r.regalos) {
      const base = comprables.find((l) => l.puesto!.id === g.puestoId)!;
      resultado.push({ productoId: g.productoId, puesto: base.puesto, nombre: g.nombre, unidadVenta: g.unidadVenta, presentacion: g.presentacion, cantidad: g.cantidad, precioUnitarioCentimos: 0, precioListaCentimos: g.precioListaCentimos, promocion: g.promocion, esRegalo: true, comprable: true });
    }
    return resultado.sort((a, b) => (a.productoId < b.productoId ? -1 : a.productoId > b.productoId ? 1 : Number(a.esRegalo) - Number(b.esRegalo)));
  }
}

/** Borra los ítems del carrito ya bloqueado por `ObtenerCarritoParaPedido`, en la misma unidad de trabajo. */
export class VaciarCarritoDelPedido {
  constructor(private readonly carrito: CarritoRepository) {}

  async ejecutar(clienteId: unknown): Promise<void> {
    await this.carrito.vaciarItems(exigirCliente(clienteId));
  }
}
