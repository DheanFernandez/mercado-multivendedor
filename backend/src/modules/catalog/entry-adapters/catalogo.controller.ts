import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ALMACEN_ARCHIVOS, type AlmacenArchivos } from '../../../shared/application/ports/almacen-archivos.port.js';
import { Public } from '../../../shared/http/actor.js';
import { AgregarDisponibilidad, AgregarOfertas, ConsultarCatalogo, ObtenerDetalleCatalogo } from '../application/use-cases/catalogo.use-cases.js';
import type { ProductoCatalogoPublico } from '../application/ports/catalogo.repository.js';

const entero = (v?: string) => (v === undefined ? undefined : Number(v));

/** Catálogo público (RF16–RF19): no requiere sesión y solo expone productos publicados. */
@Public()
@Controller('api/v1/catalogo/productos')
export class CatalogoController {
  constructor(
    @Inject(ConsultarCatalogo) private readonly consultar: ConsultarCatalogo,
    @Inject(ObtenerDetalleCatalogo) private readonly detalle: ObtenerDetalleCatalogo,
    @Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos,
    @Inject(AgregarDisponibilidad) private readonly disponibilidad: AgregarDisponibilidad,
    @Inject(AgregarOfertas) private readonly ofertas: AgregarOfertas,
  ) {}

  private vista = (p: ProductoCatalogoPublico) => ({
    ...p,
    imagenes: p.imagenes.map((i) => ({ url: this.almacen.urlPublica(i.ruta), textoAlternativo: i.textoAlternativo, orden: i.orden, ilustrativa: i.ilustrativa === true })),
  });

  @Get()
  async buscar(
    @Query('q') q?: string,
    @Query('categoriaId') categoriaId?: string,
    @Query('puestoId') puestoId?: string,
    @Query('precioMin') precioMin?: string,
    @Query('precioMax') precioMax?: string,
    @Query('orden') orden?: string,
    @Query('enOferta') enOferta?: string,
    @Query('pagina') pagina?: string,
    @Query('limite') limite?: string,
  ) {
    const r = await this.consultar.ejecutar({ q, categoriaId, puestoId, precioMin, precioMax, orden, enOferta, pagina: entero(pagina), limite: entero(limite) });
    const conOfertas = await this.ofertas.ejecutar(r.datos);
    return { ...r, datos: (await this.disponibilidad.ejecutar(conOfertas)).map(this.vista) };
  }

  @Get(':id')
  async obtener(@Param('id') id: string) {
    const [conOferta] = await this.ofertas.ejecutar([await this.detalle.ejecutar(id)]);
    const [producto] = await this.disponibilidad.ejecutar([conOferta!]);
    return this.vista(producto!);
  }
}
