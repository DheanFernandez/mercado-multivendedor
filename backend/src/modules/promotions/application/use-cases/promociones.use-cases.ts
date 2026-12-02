import { esUuid } from '../../../../shared/application/paginacion.js';
import { Rol, esAdministrador, type Actor } from '../../../../shared/domain/actor.js';
import { ErrorDeValidacion, ErrorNoEncontrado, ErrorProhibido } from '../../../../shared/domain/errors.js';
import type { PromocionVigente } from '../../domain/aplicar-promociones.js';
import { validarPromocion } from '../../domain/promocion.js';
import type { ProductoPromocionPort, PromocionGuardada, PromocionRepository } from '../ports/ports.js';

export class ProductoDePromocionNoEncontradoError extends ErrorNoEncontrado {
  constructor() { super('Producto no encontrado.'); }
}
export class PromocionNoEncontradaError extends ErrorNoEncontrado {
  constructor() { super('El producto no tiene una promoción.'); }
}

/** Solo el comerciante TITULAR gestiona las promociones de sus productos (los precios no los toca el personal); el administrador consulta. */
async function cargar(productoId: unknown, actor: Actor, productos: ProductoPromocionPort, escritura: boolean) {
  const permitido = actor.rol === Rol.COMERCIANTE || (!escritura && esAdministrador(actor));
  if (!permitido) throw new ErrorProhibido(escritura ? 'Solo el comerciante titular puede crear o quitar promociones.' : 'No tiene permiso para consultar promociones.');
  if (!esUuid(productoId)) throw new ProductoDePromocionNoEncontradoError();
  const p = await productos.producto(productoId);
  if (!p) throw new ProductoDePromocionNoEncontradoError();
  if (actor.rol === Rol.COMERCIANTE && p.usuarioIdTitular !== actor.id) throw new ErrorProhibido('El producto pertenece a otro comerciante.');
  return p;
}

/** Pone o cambia la promoción de un producto (una por producto). Pocos datos, validados con mensajes claros. */
export class GuardarPromocion {
  constructor(private readonly repo: PromocionRepository, private readonly productos: ProductoPromocionPort, private readonly reloj: () => Date = () => new Date()) {}

  async ejecutar(productoId: string, datos: Record<string, unknown>, actor: Actor): Promise<PromocionGuardada> {
    const producto = await cargar(productoId, actor, this.productos, true); // se autoriza antes de validar la entrada
    if (datos === null || typeof datos !== 'object') throw new ErrorDeValidacion('Indique los datos de la promoción.');
    let beneficio = null;
    const idBeneficio = datos['productoBeneficioId'];
    if (idBeneficio !== undefined && idBeneficio !== null && idBeneficio !== '') {
      if (!esUuid(idBeneficio)) throw new ErrorDeValidacion('El producto elegido no es válido.');
      beneficio = await this.productos.producto(idBeneficio);
      // Un producto de otro comerciante se trata como inexistente: no se revela que existe.
      if (!beneficio || beneficio.usuarioIdTitular !== actor.id) throw new ErrorDeValidacion('El producto elegido debe ser uno de sus productos.');
    }
    const validada = validarPromocion(datos, producto, beneficio, this.reloj());
    await this.repo.guardar({ productoId: producto.productoId, puestoId: producto.puestoId, datos: validada });
    return (await this.repo.obtener(producto.productoId))!;
  }
}

export class QuitarPromocion {
  constructor(private readonly repo: PromocionRepository, private readonly productos: ProductoPromocionPort) {}

  async ejecutar(productoId: string, actor: Actor): Promise<void> {
    const p = await cargar(productoId, actor, this.productos, true);
    if (!(await this.repo.quitar(p.productoId))) throw new PromocionNoEncontradaError();
  }
}

export class ObtenerPromocionDeProducto {
  constructor(private readonly repo: PromocionRepository, private readonly productos: ProductoPromocionPort) {}

  async ejecutar(productoId: string, actor: Actor): Promise<PromocionGuardada | null> {
    const p = await cargar(productoId, actor, this.productos, false);
    return this.repo.obtener(p.productoId);
  }
}

/** Promociones de los puestos del comerciante (o de todos, para el administrador). */
export class ListarMisPromociones {
  constructor(private readonly repo: PromocionRepository, private readonly productos: ProductoPromocionPort) {}

  async ejecutar(actor: Actor): Promise<PromocionGuardada[]> {
    if (esAdministrador(actor)) return this.repo.listarDePuestos(null);
    if (actor.rol !== Rol.COMERCIANTE) throw new ErrorProhibido('No tiene permiso para consultar promociones.');
    const puestos = await this.productos.idsPuestoDeTitular(actor.id);
    return puestos.length === 0 ? [] : this.repo.listarDePuestos(puestos);
  }
}

// ───────────── API pública del módulo (la usan el catálogo y el carrito; sin actor HTTP) ─────────────

const MAX_IDS = 100;

/** Promociones vigentes de varios productos (una consulta). Los productos sin promoción simplemente no aparecen. */
export class ObtenerPromocionesVigentes {
  constructor(private readonly repo: PromocionRepository, private readonly reloj: () => Date = () => new Date()) {}

  async ejecutar(productoIds: readonly string[]): Promise<PromocionVigente[]> {
    const ids = [...new Set(productoIds)];
    if (ids.length === 0) return [];
    if (ids.length > MAX_IDS) throw new ErrorDeValidacion(`No se pueden consultar más de ${MAX_IDS} productos a la vez.`);
    if (!ids.every(esUuid)) throw new ErrorDeValidacion('El producto no es válido.');
    return this.repo.vigentes(ids, this.reloj());
  }
}
