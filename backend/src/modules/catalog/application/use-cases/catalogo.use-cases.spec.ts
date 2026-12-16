import { describe, expect, it } from 'vitest';
import { ErrorDeValidacion } from '../../../../shared/domain/errors.js';
import type { CatalogoRepository, DisponibilidadPort, FiltroCatalogo, ProductoCatalogo } from '../ports/catalogo.repository.js';
import { AgregarDisponibilidad, CatalogoProductoNoEncontradoError, ConsultarCatalogo, ObtenerDetalleCatalogo } from './catalogo.use-cases.js';

const UUID = '00000000-0000-4000-8000-000000000001';
const item: ProductoCatalogo = {
  id: UUID, nombre: 'Papa', descripcion: null, precio: '3.50', unidadVenta: 'KILOGRAMO', presentacion: null,
  categoria: { id: UUID, nombre: 'Verduras', slug: 'verduras' }, puesto: { id: UUID, codigo: 'A-1', nombre: 'Verduras' }, imagenes: [],
};

function repo(total = 45) {
  const llamadas: FiltroCatalogo[] = [];
  const r: CatalogoRepository = {
    async buscar(f) { llamadas.push(f); return { items: [item], total }; },
    async detalle(id) { return id === UUID ? item : null; },
  };
  return { r, llamadas };
}

describe('ConsultarCatalogo', () => {
  it('aplica valores por defecto y calcula la paginación', async () => {
    const { r, llamadas } = repo(45);
    const res = await new ConsultarCatalogo(r).ejecutar();
    expect(llamadas[0]).toMatchObject({ orden: 'recientes', limite: 20, desplazamiento: 0 });
    expect(res).toMatchObject({ pagina: 1, limite: 20, total: 45, totalPaginas: 3 });
  });

  it('traduce página y límite a desplazamiento', async () => {
    const { r, llamadas } = repo();
    await new ConsultarCatalogo(r).ejecutar({ pagina: 3, limite: 10 });
    expect(llamadas[0]).toMatchObject({ limite: 10, desplazamiento: 20 });
  });

  it('convierte los filtros de precio a céntimos exactos', async () => {
    const { r, llamadas } = repo();
    await new ConsultarCatalogo(r).ejecutar({ precioMin: '1.10', precioMax: '9.99', q: '  papa ', categoriaId: UUID, puestoId: UUID, orden: 'precio_asc' });
    expect(llamadas[0]).toMatchObject({ precioMinCentimos: 110, precioMaxCentimos: 999, texto: 'papa', categoriaId: UUID, puestoId: UUID, orden: 'precio_asc' });
  });

  it.each([
    [{ limite: 51 }], [{ limite: 0 }], [{ pagina: 0 }], [{ pagina: 1.5 }], [{ pagina: NaN }],
    [{ precioMin: '-1' }], [{ precioMax: 'abc' }], [{ precioMin: '10', precioMax: '5' }],
    [{ categoriaId: 'no-uuid' }], [{ puestoId: "1' OR '1'='1" }], [{ orden: 'aleatorio' }], [{ q: 'x'.repeat(101) }],
  ])('rechaza consultas inválidas %j', async (consulta) => {
    const { r, llamadas } = repo();
    await expect(new ConsultarCatalogo(r).ejecutar(consulta as never)).rejects.toBeInstanceOf(ErrorDeValidacion);
    expect(llamadas).toHaveLength(0);
  });
});

describe('ObtenerDetalleCatalogo', () => {
  it('devuelve el producto visible y trata lo demás como inexistente', async () => {
    const { r } = repo();
    const caso = new ObtenerDetalleCatalogo(r);
    await expect(caso.ejecutar(UUID)).resolves.toBe(item);
    await expect(caso.ejecutar('00000000-0000-4000-8000-0000000000ff')).rejects.toBeInstanceOf(CatalogoProductoNoEncontradoError);
    await expect(caso.ejecutar('no-uuid')).rejects.toBeInstanceOf(CatalogoProductoNoEncontradoError);
  });
});

describe('AgregarDisponibilidad (spec 004, E6-B)', () => {
  const OTRO = '00000000-0000-4000-8000-000000000002';
  const otro: ProductoCatalogo = { ...item, id: OTRO, nombre: 'Camote' };
  const puerto = (m: Map<string, number>): DisponibilidadPort & { pedidos: string[][] } => {
    const pedidos: string[][] = [];
    return { pedidos, async disponibles(ids) { pedidos.push([...ids]); return m; } };
  };

  it('CA-E6-06 · disponible = unidades > 0; un producto que falta en la respuesta no está disponible', async () => {
    const p = puerto(new Map([[UUID, 3]]));
    const r = await new AgregarDisponibilidad(p).ejecutar([item, otro]);
    expect(r.map((x) => [x.id, x.disponible])).toEqual([[UUID, true], [OTRO, false]]);
    expect(p.pedidos).toEqual([[UUID, OTRO]]); // una sola consulta por página
  });

  it('CA-E6-08 · nunca expone cantidades: solo añade el booleano', async () => {
    const [r] = await new AgregarDisponibilidad(puerto(new Map([[UUID, 37]]))).ejecutar([item]);
    expect(Object.keys(r!).sort()).toEqual([...Object.keys(item), 'disponible'].sort());
    expect(JSON.stringify(r)).not.toMatch(/37|stock/i);
  });

  it('si Inventario falla, devuelve los productos sin el campo (no inventa un valor)', async () => {
    const roto: DisponibilidadPort = { disponibles: () => Promise.reject(new Error('sin conexión')) };
    const [r] = await new AgregarDisponibilidad(roto).ejecutar([item]);
    expect(r).toEqual(item);
    expect(r).not.toHaveProperty('disponible');
  });

  it('una página vacía no consulta Inventario', async () => {
    const p = puerto(new Map());
    expect(await new AgregarDisponibilidad(p).ejecutar([])).toEqual([]);
    expect(p.pedidos).toHaveLength(0);
  });
});
