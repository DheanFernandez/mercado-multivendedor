import { beforeEach, describe, expect, it } from 'vitest';
import type { Actor } from '../../../../shared/domain/actor.js';
import { ErrorDeValidacion, ErrorProhibido } from '../../../../shared/domain/errors.js';
import { GuardarPromocion, ListarMisPromociones, ObtenerPromocionDeProducto, ObtenerPromocionesVigentes, ProductoDePromocionNoEncontradoError, PromocionNoEncontradaError, QuitarPromocion } from './promociones.use-cases.js';
import { ProductosPromocionEnMemoria, PromocionesEnMemoria } from './test-doubles.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ANA: Actor = { id: id(1), rol: 'COMERCIANTE' };
const BETO: Actor = { id: id(2), rol: 'COMERCIANTE' };
const TRABAJADOR: Actor = { id: id(3), rol: 'TRABAJADOR_PUESTO' };
const ADMIN: Actor = { id: id(4), rol: 'ADMINISTRADOR' };
const CLIENTE: Actor = { id: id(5), rol: 'CLIENTE' };
const PALTA = id(101); // kg, S/ 8.50, puesto de Ana
const MANGO = id(102); // kg, S/ 6.00, puesto de Ana
const HUEVOS = id(103); // unidad, S/ 0.50, puesto de Ana
const PAPA = id(104); // kg, puesto de Beto
const PUESTO_ANA = id(201);
const PUESTO_BETO = id(202);
const AHORA = new Date('2026-12-02T12:00:00Z');

let productos: ProductosPromocionEnMemoria;
let repo: PromocionesEnMemoria;
let guardar: GuardarPromocion;
let quitar: QuitarPromocion;
let obtener: ObtenerPromocionDeProducto;
let listar: ListarMisPromociones;

beforeEach(() => {
  productos = new ProductosPromocionEnMemoria();
  const alta = (productoId: string, puestoId: string, usuarioIdTitular: string, nombre: string, unidadVenta: string, precioCentimos: number) =>
    productos.productos.set(productoId, { productoId, puestoId, usuarioIdTitular, nombre, unidadVenta, precioCentimos });
  alta(PALTA, PUESTO_ANA, ANA.id, 'Palta fuerte', 'KILOGRAMO', 850);
  alta(MANGO, PUESTO_ANA, ANA.id, 'Mango Kent', 'KILOGRAMO', 600);
  alta(HUEVOS, PUESTO_ANA, ANA.id, 'Huevos', 'UNIDAD', 50);
  alta(PAPA, PUESTO_BETO, BETO.id, 'Papa', 'KILOGRAMO', 350);
  repo = new PromocionesEnMemoria((pid) => productos.productos.get(pid));
  guardar = new GuardarPromocion(repo, productos, () => AHORA);
  quitar = new QuitarPromocion(repo, productos);
  obtener = new ObtenerPromocionDeProducto(repo, productos);
  listar = new ListarMisPromociones(repo, productos);
});

describe('poner un precio de oferta (el caso de pocos clics)', () => {
  it('guarda el precio rebajado y lo devuelve con el producto', async () => {
    const p = await guardar.ejecutar(PALTA, { tipo: 'PRECIO_OFERTA', precioOferta: '6.90' }, ANA);
    expect(p).toMatchObject({ tipo: 'PRECIO_OFERTA', precioOfertaCentimos: 690, productoNombre: 'Palta fuerte', activa: true });
  });
  it('el precio de oferta debe ser menor que el actual y válido', async () => {
    for (const precioOferta of ['8.50', '9.00', '0', '-1', 'abc', 6.123, undefined]) {
      await expect(guardar.ejecutar(PALTA, { tipo: 'PRECIO_OFERTA', precioOferta }, ANA), String(precioOferta)).rejects.toBeInstanceOf(ErrorDeValidacion);
    }
    await expect(guardar.ejecutar(PALTA, { tipo: 'PRECIO_OFERTA', precioOferta: '9' }, ANA)).rejects.toThrow(/menor que el precio actual \(S\/ 8\.50\)/);
  });
  it('volver a guardar reemplaza la promoción (una por producto) y cambiar de tipo no deja datos del tipo anterior', async () => {
    await guardar.ejecutar(PALTA, { tipo: 'PRECIO_OFERTA', precioOferta: '6.90' }, ANA);
    const p = await guardar.ejecutar(PALTA, { tipo: 'REGALO', compraMinima: 2, productoBeneficioId: MANGO, cantidadRegalo: 1 }, ANA);
    expect(p).toMatchObject({ tipo: 'REGALO', precioOfertaCentimos: null, compraMinima: 2, cantidadRegalo: 1, productoBeneficio: { id: MANGO, nombre: 'Mango Kent' } });
    expect(repo.filas.size).toBe(1);
  });
  it('la fecha de fin, si se indica, debe ser futura', async () => {
    await expect(guardar.ejecutar(PALTA, { tipo: 'PRECIO_OFERTA', precioOferta: '6.90', vigenteHasta: '2026-12-01T00:00:00Z' }, ANA)).rejects.toThrow(/futura/);
    const p = await guardar.ejecutar(PALTA, { tipo: 'PRECIO_OFERTA', precioOferta: '6.90', vigenteHasta: '2026-12-31T23:59:00Z' }, ANA);
    expect(p.vigenteHasta?.toISOString()).toBe('2026-12-31T23:59:00.000Z');
  });
});

describe('regalo por compra', () => {
  it('lleva N, regalo de otro producto de su puesto (o del mismo: lleva 2, el tercero gratis)', async () => {
    expect(await guardar.ejecutar(PALTA, { tipo: 'REGALO', compraMinima: 3, productoBeneficioId: MANGO, cantidadRegalo: 0.5 }, ANA)).toMatchObject({ cantidadRegalo: 0.5 });
    expect(await guardar.ejecutar(PALTA, { tipo: 'REGALO', compraMinima: 2, productoBeneficioId: PALTA, cantidadRegalo: 1 }, ANA)).toMatchObject({ productoBeneficio: { id: PALTA } });
  });
  it('exige el producto regalado, una cantidad válida para su unidad y que sea de su puesto', async () => {
    const base = { tipo: 'REGALO', compraMinima: 2, cantidadRegalo: 1 };
    await expect(guardar.ejecutar(PALTA, base, ANA)).rejects.toThrow(/Elija el producto que se regala/);
    await expect(guardar.ejecutar(PALTA, { ...base, productoBeneficioId: PAPA }, ANA)).rejects.toBeInstanceOf(ErrorDeValidacion); // de otro comerciante
    await expect(guardar.ejecutar(PALTA, { ...base, productoBeneficioId: HUEVOS, cantidadRegalo: 1.5 }, ANA)).rejects.toThrow(/unidades completas/);
    await expect(guardar.ejecutar(PALTA, { ...base, productoBeneficioId: MANGO, cantidadRegalo: 0 }, ANA)).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(guardar.ejecutar(PALTA, { ...base, compraMinima: 0, productoBeneficioId: MANGO }, ANA)).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(guardar.ejecutar(HUEVOS, { ...base, compraMinima: 1.5, productoBeneficioId: MANGO }, ANA)).rejects.toThrow(/unidades completas/);
  });
});

describe('descuento en otro producto', () => {
  it('porcentaje entero de 1 a 90 sobre otro producto del puesto', async () => {
    expect(await guardar.ejecutar(PALTA, { tipo: 'DESCUENTO_OTRO', compraMinima: 3, productoBeneficioId: MANGO, porcentajeDescuento: 20 }, ANA)).toMatchObject({ tipo: 'DESCUENTO_OTRO', porcentajeDescuento: 20 });
    for (const porcentajeDescuento of [0, 91, 12.5, '20', undefined]) {
      await expect(guardar.ejecutar(PALTA, { tipo: 'DESCUENTO_OTRO', compraMinima: 3, productoBeneficioId: MANGO, porcentajeDescuento }, ANA), String(porcentajeDescuento)).rejects.toBeInstanceOf(ErrorDeValidacion);
    }
  });
  it('debe ser en OTRO producto', async () => {
    await expect(guardar.ejecutar(PALTA, { tipo: 'DESCUENTO_OTRO', compraMinima: 3, productoBeneficioId: PALTA, porcentajeDescuento: 20 }, ANA)).rejects.toThrow(/otro producto/);
  });
});

describe('permisos', () => {
  it('solo el comerciante titular pone, cambia o quita promociones; otro comerciante, el personal y el cliente reciben 403', async () => {
    for (const actor of [BETO, TRABAJADOR, ADMIN, CLIENTE]) {
      await expect(guardar.ejecutar(PALTA, { tipo: 'PRECIO_OFERTA', precioOferta: '6.90' }, actor)).rejects.toBeInstanceOf(ErrorProhibido);
      await expect(quitar.ejecutar(PALTA, actor)).rejects.toBeInstanceOf(ErrorProhibido);
    }
    expect(repo.filas.size).toBe(0);
  });
  it('se autoriza antes de validar la entrada: otro comerciante recibe 403 aunque mande datos inválidos', async () => {
    await expect(guardar.ejecutar(PALTA, { tipo: 'nada' }, BETO)).rejects.toBeInstanceOf(ErrorProhibido);
  });
  it('el administrador consulta; el personal y el cliente no', async () => {
    await guardar.ejecutar(PALTA, { tipo: 'PRECIO_OFERTA', precioOferta: '6.90' }, ANA);
    expect((await obtener.ejecutar(PALTA, ADMIN))?.tipo).toBe('PRECIO_OFERTA');
    expect((await listar.ejecutar(ADMIN)).length).toBe(1);
    for (const actor of [TRABAJADOR, CLIENTE]) {
      await expect(obtener.ejecutar(PALTA, actor)).rejects.toBeInstanceOf(ErrorProhibido);
      await expect(listar.ejecutar(actor)).rejects.toBeInstanceOf(ErrorProhibido);
    }
    await expect(obtener.ejecutar(PALTA, BETO)).rejects.toBeInstanceOf(ErrorProhibido);
  });
  it('cada comerciante lista solo las promociones de sus puestos', async () => {
    await guardar.ejecutar(PALTA, { tipo: 'PRECIO_OFERTA', precioOferta: '6.90' }, ANA);
    await guardar.ejecutar(PAPA, { tipo: 'PRECIO_OFERTA', precioOferta: '2.90' }, BETO);
    expect((await listar.ejecutar(ANA)).map((p) => p.productoId)).toEqual([PALTA]);
    expect((await listar.ejecutar(BETO)).map((p) => p.productoId)).toEqual([PAPA]);
  });
  it('producto inexistente o identificador inválido: no encontrado', async () => {
    await expect(guardar.ejecutar(id(999), { tipo: 'PRECIO_OFERTA', precioOferta: '1' }, ANA)).rejects.toBeInstanceOf(ProductoDePromocionNoEncontradoError);
    await expect(obtener.ejecutar('abc', ANA)).rejects.toBeInstanceOf(ProductoDePromocionNoEncontradoError);
  });
});

describe('quitar y consultar', () => {
  it('quitar deja el producto sin promoción; quitar de nuevo informa que no había', async () => {
    await guardar.ejecutar(PALTA, { tipo: 'PRECIO_OFERTA', precioOferta: '6.90' }, ANA);
    await quitar.ejecutar(PALTA, ANA);
    expect(await obtener.ejecutar(PALTA, ANA)).toBeNull();
    await expect(quitar.ejecutar(PALTA, ANA)).rejects.toBeInstanceOf(PromocionNoEncontradaError);
  });
  it('las promociones vigentes (API pública) omiten las vencidas', async () => {
    await guardar.ejecutar(PALTA, { tipo: 'PRECIO_OFERTA', precioOferta: '6.90', vigenteHasta: '2026-12-10T00:00:00Z' }, ANA);
    const antes = new ObtenerPromocionesVigentes(repo, () => AHORA);
    const despues = new ObtenerPromocionesVigentes(repo, () => new Date('2026-12-11T00:00:00Z'));
    expect((await antes.ejecutar([PALTA])).length).toBe(1);
    expect(await despues.ejecutar([PALTA])).toEqual([]);
    await expect(antes.ejecutar(['x'])).rejects.toBeInstanceOf(ErrorDeValidacion);
  });
});
