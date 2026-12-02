import { beforeEach, describe, expect, it } from 'vitest';
import type { Actor } from '../../../../shared/domain/actor.js';
import { ErrorDeValidacion, ErrorProhibido } from '../../../../shared/domain/errors.js';
import {
  ClaveOperacionReutilizadaError,
  ProductoNoEncontradoError,
  ReservaNoEncontradaError,
  ReservaYaConfirmadaError,
  ReservaYaLiberadaError,
  StockFisicoInsuficienteError,
  StockInsuficienteError,
} from '../../domain/errors.js';
import {
  ConfirmarVentaReservada,
  ConsultarDisponibilidad,
  ConsultarDisponibilidades,
  ConsultarInventarioProducto,
  ExpirarReservasVencidas,
  LiberarReserva,
  ListarInventario,
  ListarMovimientos,
  RegistrarMovimientoStock,
  ReservarInventario,
} from './inventario.use-cases.js';
import { InventarioEnMemoria, PropiedadEnMemoria } from './test-doubles.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const A: Actor = { id: id(1), rol: 'COMERCIANTE' };
const B: Actor = { id: id(2), rol: 'COMERCIANTE' };
const CLIENTE: Actor = { id: id(3), rol: 'CLIENTE' };
const ADMIN: Actor = { id: id(4), rol: 'ADMINISTRADOR' };
const TRABAJADOR: Actor = { id: id(5), rol: 'TRABAJADOR_PUESTO' };
const P1 = id(101); // del comerciante A
const P2 = id(102); // del comerciante A
const PB = id(103); // del comerciante B
const futuro = () => new Date(Date.now() + 3_600_000);

let inv: InventarioEnMemoria;
let prop: PropiedadEnMemoria;
let registrar: RegistrarMovimientoStock;
let reservar: ReservarInventario;
let liberar: LiberarReserva;
let confirmar: ConfirmarVentaReservada;

beforeEach(async () => {
  inv = new InventarioEnMemoria();
  prop = new PropiedadEnMemoria();
  prop.productos.set(P1, { puestoId: id(201), usuarioIdTitular: A.id });
  prop.productos.set(P2, { puestoId: id(201), usuarioIdTitular: A.id });
  prop.productos.set(PB, { puestoId: id(202), usuarioIdTitular: B.id });
  registrar = new RegistrarMovimientoStock(inv, prop);
  reservar = new ReservarInventario(inv);
  liberar = new LiberarReserva(inv);
  confirmar = new ConfirmarVentaReservada(inv);
  await registrar.ejecutar(P1, { tipo: 'INGRESO', cantidad: 10 }, A);
  await registrar.ejecutar(P2, { tipo: 'INGRESO', cantidad: 5 }, A);
});

describe('RegistrarMovimientoStock (RF12, RF13)', () => {
  it('registra ingresos, devoluciones y ajustes y genera un movimiento por cada uno', async () => {
    await registrar.ejecutar(P1, { tipo: 'DEVOLUCION', cantidad: 2 }, A);
    const v = await registrar.ejecutar(P1, { tipo: 'AJUSTE', cantidad: -3, motivo: 'merma' }, A);
    expect(v).toMatchObject({ stockFisico: 9, stockReservado: 0, stockDisponible: 9 });
    const mov = await new ListarMovimientos(inv, prop).ejecutar(P1, A);
    expect(mov.datos.map((m) => m.tipo)).toEqual(['AJUSTE', 'DEVOLUCION', 'INGRESO']);
    expect(mov.datos[0]).toMatchObject({ variacionFisica: -3, stockFisicoDespues: 9, motivo: 'merma', actorId: A.id });
  });

  it('un ajuste exige motivo, el ingreso no admite cantidades negativas y el tipo debe ser manual', async () => {
    await expect(registrar.ejecutar(P1, { tipo: 'AJUSTE', cantidad: -1 }, A)).rejects.toThrow(ErrorDeValidacion);
    await expect(registrar.ejecutar(P1, { tipo: 'INGRESO', cantidad: -1 }, A)).rejects.toThrow(ErrorDeValidacion);
    await expect(registrar.ejecutar(P1, { tipo: 'VENTA', cantidad: 1 }, A)).rejects.toThrow(ErrorDeValidacion);
    await expect(registrar.ejecutar(P1, { tipo: 'INGRESO', cantidad: 1.5 }, A)).rejects.toThrow(ErrorDeValidacion);
  });

  it('prevención de stock negativo: un ajuste no puede bajar de cero ni de lo reservado', async () => {
    await expect(registrar.ejecutar(P2, { tipo: 'AJUSTE', cantidad: -6, motivo: 'x' }, A)).rejects.toThrow(StockFisicoInsuficienteError);
    await reservar.ejecutar({ claveOperacion: 'o1', items: [{ productoId: P2, cantidad: 4 }], expiraEn: futuro() });
    await expect(registrar.ejecutar(P2, { tipo: 'AJUSTE', cantidad: -2, motivo: 'x' }, A)).rejects.toThrow(StockFisicoInsuficienteError);
    expect((await inv.obtener(P2))!.stockFisico).toBe(5);
  });

  it('autorización: solo el titular escribe (acceso cruzado, cliente, trabajador y administrador reciben 403)', async () => {
    for (const actor of [B, CLIENTE, TRABAJADOR, ADMIN]) {
      await expect(registrar.ejecutar(P1, { tipo: 'INGRESO', cantidad: 1 }, actor)).rejects.toThrow(ErrorProhibido);
    }
    expect((await inv.obtener(P1))!.stockFisico).toBe(10);
  });

  it('autoriza antes de validar la entrada y distingue producto inexistente', async () => {
    await expect(registrar.ejecutar(P1, { tipo: 'basura', cantidad: 'x' }, B)).rejects.toThrow(ErrorProhibido);
    await expect(registrar.ejecutar(id(999), { tipo: 'INGRESO', cantidad: 1 }, A)).rejects.toThrow(ProductoNoEncontradoError);
    await expect(registrar.ejecutar('no-uuid', { tipo: 'INGRESO', cantidad: 1 }, A)).rejects.toThrow(ProductoNoEncontradoError);
  });
});

describe('cantidades por unidad de venta', () => {
  const KG = id(111);
  const MANOJO = id(112);
  const UNIDAD = id(113);
  beforeEach(() => {
    prop.productos.set(KG, { puestoId: id(201), usuarioIdTitular: A.id, unidadVenta: 'KILOGRAMO' });
    prop.productos.set(MANOJO, { puestoId: id(201), usuarioIdTitular: A.id, unidadVenta: 'MANOJO' });
    prop.productos.set(UNIDAD, { puestoId: id(201), usuarioIdTitular: A.id, unidadVenta: 'UNIDAD' });
  });
  it('Palta fuerte (kg): 40 kg en el puesto, 4.5 reservados y 35.5 disponibles', async () => {
    await registrar.ejecutar(KG, { tipo: 'INGRESO', cantidad: 40 }, A);
    await reservar.ejecutar({ claveOperacion: 'p-1', items: [{ productoId: KG, cantidad: 4.5 }], expiraEn: futuro() });
    expect(await new ConsultarInventarioProducto(inv, prop).ejecutar(KG, A)).toMatchObject({ unidadVenta: 'KILOGRAMO', stockFisico: 40, stockReservado: 4.5, stockDisponible: 35.5 });
  });
  it('kilogramo admite 0.25, 0.5, 1, 1.75 y 10.5 y suma exacto', async () => {
    let total = 0;
    for (const c of [0.25, 0.5, 1, 1.75, 10.5]) {
      const r = await registrar.ejecutar(KG, { tipo: 'INGRESO', cantidad: c }, A);
      total = Math.round((total + c) * 1000) / 1000;
      expect(r.stockFisico).toBe(total);
    }
    expect(total).toBe(14);
  });
  it('manojo y unidad no admiten fracciones (ni en ingreso, devolución o ajuste) pero sí enteros', async () => {
    for (const pid of [MANOJO, UNIDAD]) {
      for (const tipo of ['INGRESO', 'DEVOLUCION', 'AJUSTE'] as const) {
        await expect(registrar.ejecutar(pid, { tipo, cantidad: 1.5, motivo: 'x' }, A), `${pid} ${tipo}`).rejects.toThrow(/unidades completas/);
      }
      expect((await registrar.ejecutar(pid, { tipo: 'INGRESO', cantidad: 25 }, A)).stockFisico).toBe(25);
    }
    await reservar.ejecutar({ claveOperacion: 'm-1', items: [{ productoId: MANOJO, cantidad: 5 }], expiraEn: futuro() });
    expect(await new ConsultarInventarioProducto(inv, prop).ejecutar(MANOJO, A)).toMatchObject({ unidadVenta: 'MANOJO', stockFisico: 25, stockReservado: 5, stockDisponible: 20 });
  });
  it('rechaza más de 3 decimales y cantidades que no son números', async () => {
    for (const c of [0.0005, 10.5555, '10.5', NaN]) {
      await expect(registrar.ejecutar(KG, { tipo: 'INGRESO', cantidad: c }, A), String(c)).rejects.toBeInstanceOf(ErrorDeValidacion);
    }
  });
});

describe('Consultas (RF14, HU15)', () => {
  it('el titular y el administrador consultan; B y el cliente no', async () => {
    const c = new ConsultarInventarioProducto(inv, prop);
    expect(await c.ejecutar(P1, A)).toMatchObject({ stockFisico: 10, stockDisponible: 10 });
    expect(await c.ejecutar(P1, ADMIN)).toMatchObject({ stockFisico: 10 });
    await expect(c.ejecutar(P1, B)).rejects.toThrow(ErrorProhibido);
    await expect(c.ejecutar(P1, CLIENTE)).rejects.toThrow(ErrorProhibido);
    await expect(new ListarMovimientos(inv, prop).ejecutar(P1, B)).rejects.toThrow(ErrorProhibido);
  });

  it('un producto sin existencias registradas se informa con ceros', async () => {
    prop.productos.set(id(150), { puestoId: id(201), usuarioIdTitular: A.id });
    expect(await new ConsultarInventarioProducto(inv, prop).ejecutar(id(150), A)).toMatchObject({ stockFisico: 0, stockDisponible: 0 });
  });

  it('el listado de un comerciante solo incluye sus puestos y no admite el puesto de otro', async () => {
    await registrar.ejecutar(PB, { tipo: 'INGRESO', cantidad: 7 }, B);
    const l = new ListarInventario(inv, prop);
    expect((await l.ejecutar(A)).datos.map((d) => d.productoId).sort()).toEqual([P1, P2]);
    expect((await l.ejecutar(B)).datos.map((d) => d.productoId)).toEqual([PB]);
    expect((await l.ejecutar(ADMIN)).total).toBe(3);
    await expect(l.ejecutar(A, { puestoId: id(202) })).rejects.toThrow(ErrorProhibido);
    await expect(l.ejecutar(CLIENTE)).rejects.toThrow(ErrorProhibido);
    await expect(l.ejecutar(A, { puestoId: 'x' })).rejects.toThrow(ErrorDeValidacion);
  });
});

describe('ReservarInventario (RF15, RF25, ADR-003)', () => {
  it('stock suficiente: reserva y deja el disponible actualizado', async () => {
    const r = await reservar.ejecutar({ claveOperacion: 'pedido-1', items: [{ productoId: P1, cantidad: 4 }], expiraEn: futuro() });
    expect(r).toMatchObject({ repetida: false, reservas: [{ productoId: P1, cantidad: 4, estado: 'RESERVADA' }] });
    expect(await inv.obtener(P1)).toMatchObject({ stockFisico: 10, stockReservado: 4, stockDisponible: 6 });
    expect(await new ConsultarDisponibilidad(inv).ejecutar(P1)).toBe(6);
  });

  it('stock insuficiente: respuesta controlada y nada cambia', async () => {
    await expect(reservar.ejecutar({ claveOperacion: 'p', items: [{ productoId: P1, cantidad: 11 }], expiraEn: futuro() })).rejects.toThrow(StockInsuficienteError);
    expect(await inv.obtener(P1)).toMatchObject({ stockReservado: 0 });
  });

  it('el último stock se concede a una sola operación', async () => {
    await reservar.ejecutar({ claveOperacion: 'c1', items: [{ productoId: P2, cantidad: 5 }], expiraEn: futuro() });
    await expect(reservar.ejecutar({ claveOperacion: 'c2', items: [{ productoId: P2, cantidad: 1 }], expiraEn: futuro() })).rejects.toThrow(StockInsuficienteError);
  });

  it('es todo-o-nada: si un producto no alcanza, ninguno se reserva', async () => {
    await expect(
      reservar.ejecutar({ claveOperacion: 'p', items: [{ productoId: P1, cantidad: 3 }, { productoId: P2, cantidad: 6 }], expiraEn: futuro() }),
    ).rejects.toThrow(StockInsuficienteError);
    expect(await inv.obtener(P1)).toMatchObject({ stockReservado: 0 });
    expect(inv.reservas).toHaveLength(0);
  });

  it('integridad ante un fallo a mitad de la transacción: no queda nada reservado ni registrado', async () => {
    inv.fallarEnItem = 1;
    await expect(
      reservar.ejecutar({ claveOperacion: 'p', items: [{ productoId: P1, cantidad: 3 }, { productoId: P2, cantidad: 1 }], expiraEn: futuro() }),
    ).rejects.toThrow('Fallo simulado');
    expect(await inv.obtener(P1)).toMatchObject({ stockReservado: 0 });
    expect(inv.reservas).toHaveLength(0);
    expect((await new ListarMovimientos(inv, prop).ejecutar(P1, A)).datos.map((m) => m.tipo)).toEqual(['INGRESO']);
  });

  it('un producto sin existencias registradas no se puede reservar', async () => {
    await expect(reservar.ejecutar({ claveOperacion: 'p', items: [{ productoId: id(150), cantidad: 1 }], expiraEn: futuro() })).rejects.toThrow(StockInsuficienteError);
  });

  it('idempotencia: repetir la misma clave devuelve el resultado anterior sin reservar otra vez', async () => {
    const solicitud = { claveOperacion: 'pedido-9', items: [{ productoId: P1, cantidad: 4 }], expiraEn: futuro() };
    const primera = await reservar.ejecutar(solicitud);
    const segunda = await reservar.ejecutar(solicitud);
    expect(primera.repetida).toBe(false);
    expect(segunda).toMatchObject({ repetida: true, reservas: [{ productoId: P1, cantidad: 4, estado: 'RESERVADA' }] });
    expect((await inv.obtener(P1))!.stockReservado).toBe(4);
  });

  it('reutilizar la clave con otra cantidad u otros productos es un conflicto', async () => {
    await reservar.ejecutar({ claveOperacion: 'k', items: [{ productoId: P1, cantidad: 2 }], expiraEn: futuro() });
    await expect(reservar.ejecutar({ claveOperacion: 'k', items: [{ productoId: P1, cantidad: 3 }], expiraEn: futuro() })).rejects.toThrow(ClaveOperacionReutilizadaError);
    await expect(reservar.ejecutar({ claveOperacion: 'k', items: [{ productoId: P2, cantidad: 2 }], expiraEn: futuro() })).rejects.toThrow(ClaveOperacionReutilizadaError);
  });

  it('valida la solicitud', async () => {
    const ok = { productoId: P1, cantidad: 1 };
    const llamar = (x: object) => reservar.ejecutar({ claveOperacion: 'k', items: [ok], expiraEn: futuro(), ...x });
    await expect(llamar({ claveOperacion: '' })).rejects.toThrow(ErrorDeValidacion);
    await expect(llamar({ claveOperacion: 'a b' })).rejects.toThrow(ErrorDeValidacion);
    await expect(llamar({ items: [] })).rejects.toThrow(ErrorDeValidacion);
    await expect(llamar({ items: [ok, ok] })).rejects.toThrow(ErrorDeValidacion);
    await expect(llamar({ items: [{ productoId: 'x', cantidad: 1 }] })).rejects.toThrow(ErrorDeValidacion);
    await expect(llamar({ items: [{ productoId: P1, cantidad: 0 }] })).rejects.toThrow(ErrorDeValidacion);
    await expect(llamar({ expiraEn: new Date(Date.now() - 1000) })).rejects.toThrow(ErrorDeValidacion);
    await expect(llamar({ expiraEn: 'mañana' })).rejects.toThrow(ErrorDeValidacion);
  });
});

describe('Liberación, venta y expiración', () => {
  const reservarP1 = (clave = 'o1', cantidad = 4, expiraEn = futuro()) => reservar.ejecutar({ claveOperacion: clave, items: [{ productoId: P1, cantidad }], expiraEn });

  it('liberar devuelve las unidades y es idempotente', async () => {
    await reservarP1();
    expect(await liberar.ejecutar('o1')).toEqual({ liberadas: 4 });
    expect(await liberar.ejecutar('o1')).toEqual({ liberadas: 0 });
    expect(await inv.obtener(P1)).toMatchObject({ stockFisico: 10, stockReservado: 0 });
  });

  it('confirmar la venta baja físico y reservado una sola vez', async () => {
    await reservarP1();
    expect(await confirmar.ejecutar('o1')).toEqual({ confirmadas: 4 });
    expect(await confirmar.ejecutar('o1')).toEqual({ confirmadas: 0 });
    expect(await inv.obtener(P1)).toMatchObject({ stockFisico: 6, stockReservado: 0, stockDisponible: 6 });
  });

  it('no se puede liberar una venta confirmada ni confirmar una reserva liberada; clave inexistente', async () => {
    await reservarP1('v');
    await confirmar.ejecutar('v');
    await expect(liberar.ejecutar('v')).rejects.toThrow(ReservaYaConfirmadaError);
    await reservarP1('l', 2);
    await liberar.ejecutar('l');
    await expect(confirmar.ejecutar('l')).rejects.toThrow(ReservaYaLiberadaError);
    await expect(liberar.ejecutar('nada')).rejects.toThrow(ReservaNoEncontradaError);
    await expect(confirmar.ejecutar('nada')).rejects.toThrow(ReservaNoEncontradaError);
  });

  it('un reintento de la reserva tras liberarla informa su estado anterior y no reserva de nuevo', async () => {
    await reservarP1('r');
    await liberar.ejecutar('r');
    const r = await reservarP1('r');
    expect(r).toMatchObject({ repetida: true, reservas: [{ estado: 'LIBERADA' }] });
    expect((await inv.obtener(P1))!.stockReservado).toBe(0);
  });

  it('la expiración libera solo las reservas vencidas y es idempotente', async () => {
    const t0 = new Date('2026-11-05T10:00:00Z');
    const expirar = new ExpirarReservasVencidas(inv, () => new Date('2026-11-05T11:00:00Z'));
    await new ReservarInventario(inv, () => t0).ejecutar({ claveOperacion: 'viejo', items: [{ productoId: P1, cantidad: 3 }], expiraEn: new Date('2026-11-05T10:30:00Z') });
    await new ReservarInventario(inv, () => t0).ejecutar({ claveOperacion: 'vigente', items: [{ productoId: P1, cantidad: 2 }], expiraEn: new Date('2026-11-05T12:00:00Z') });
    expect(await expirar.ejecutar()).toEqual({ reservasLiberadas: 1, unidades: 3 });
    expect(await expirar.ejecutar()).toEqual({ reservasLiberadas: 0, unidades: 0 });
    expect(await inv.obtener(P1)).toMatchObject({ stockReservado: 2 });
  });

  it('una reserva ya confirmada no se expira', async () => {
    const t0 = new Date('2026-11-05T10:00:00Z');
    await new ReservarInventario(inv, () => t0).ejecutar({ claveOperacion: 'pagado', items: [{ productoId: P1, cantidad: 3 }], expiraEn: new Date('2026-11-05T10:30:00Z') });
    await confirmar.ejecutar('pagado');
    expect(await new ExpirarReservasVencidas(inv, () => new Date('2026-11-05T11:00:00Z')).ejecutar()).toEqual({ reservasLiberadas: 0, unidades: 0 });
    expect(await inv.obtener(P1)).toMatchObject({ stockFisico: 7, stockReservado: 0 });
  });
});

describe('ConsultarDisponibilidades (spec 004, E6-B; solo lectura)', () => {
  it('CA-E6-07 · disponible = físico − reservado, coherente con la reserva (5 y 5 → 0; 5 y 4 → 1)', async () => {
    const consultar = new ConsultarDisponibilidades(inv);
    await reservar.ejecutar({ claveOperacion: 'e6-a', items: [{ productoId: P2, cantidad: 4 }], expiraEn: futuro() });
    expect((await consultar.ejecutar([P2])).get(P2)).toBe(1);
    await reservar.ejecutar({ claveOperacion: 'e6-b', items: [{ productoId: P2, cantidad: 1 }], expiraEn: futuro() });
    expect((await consultar.ejecutar([P2])).get(P2)).toBe(0);
    const e = await new ConsultarInventarioProducto(inv, prop).ejecutar(P2, A);
    expect(e).toMatchObject({ stockFisico: 5, stockReservado: 5, stockDisponible: 0 });
  });

  it('CA-E6-06 · varios productos a la vez; sin existencias registradas vale 0; ids repetidos se consultan una vez', async () => {
    const r = await new ConsultarDisponibilidades(inv).ejecutar([P1, P2, PB, P1]);
    expect([...r.entries()]).toEqual([
      [P1, 10],
      [P2, 5],
      [PB, 0],
    ]);
  });

  it('no modifica existencias ni reservas y valida la entrada', async () => {
    const consultar = new ConsultarDisponibilidades(inv);
    const antes = await new ConsultarInventarioProducto(inv, prop).ejecutar(P1, A);
    await consultar.ejecutar([P1]);
    expect(await new ConsultarInventarioProducto(inv, prop).ejecutar(P1, A)).toEqual(antes);
    await expect(consultar.ejecutar(['no-es-uuid'])).rejects.toThrow(ErrorDeValidacion);
    await expect(consultar.ejecutar(Array.from({ length: 101 }, (_, i) => id(1000 + i)))).rejects.toThrow(ErrorDeValidacion);
    expect((await consultar.ejecutar([])).size).toBe(0);
  });
});

describe('Trabajador de puesto asignado (roles, Fase 3)', () => {
  const asignar = () => {
    prop.productos.set(P1, { puestoId: id(201), usuarioIdTitular: A.id, usuarioIdsTrabajadores: [TRABAJADOR.id] });
    prop.productos.set(P2, { puestoId: id(201), usuarioIdTitular: A.id, usuarioIdsTrabajadores: [TRABAJADOR.id] });
  };

  it('registra ingresos y ajustes en su puesto y el movimiento queda a su nombre', async () => {
    asignar();
    await registrar.ejecutar(P1, { tipo: 'INGRESO', cantidad: 3 }, TRABAJADOR);
    await registrar.ejecutar(P1, { tipo: 'AJUSTE', cantidad: -1, motivo: 'merma' }, TRABAJADOR);
    expect((await inv.obtener(P1))!.stockFisico).toBe(12);
    const movs = await new ListarMovimientos(inv, prop).ejecutar(P1, TRABAJADOR);
    expect(movs.datos[0]).toMatchObject({ tipo: 'AJUSTE', actorId: TRABAJADOR.id });
  });

  it('no opera en puestos que no tiene asignados (otro comerciante)', async () => {
    asignar();
    await expect(registrar.ejecutar(PB, { tipo: 'INGRESO', cantidad: 1 }, TRABAJADOR)).rejects.toThrow(ErrorProhibido);
    await expect(new ConsultarInventarioProducto(inv, prop).ejecutar(PB, TRABAJADOR)).rejects.toThrow(ErrorProhibido);
  });

  it('el listado solo incluye sus puestos asignados; sin asignación queda vacío', async () => {
    await registrar.ejecutar(PB, { tipo: 'INGRESO', cantidad: 7 }, B);
    const l = new ListarInventario(inv, prop);
    expect((await l.ejecutar(TRABAJADOR)).total).toBe(0);
    asignar();
    expect((await l.ejecutar(TRABAJADOR)).datos.map((d) => d.productoId).sort()).toEqual([P1, P2]);
    await expect(l.ejecutar(TRABAJADOR, { puestoId: id(202) })).rejects.toThrow(ErrorProhibido);
  });

  it('un comerciante asignado como trabajador de otro puesto no gana permisos por ello', async () => {
    prop.productos.set(PB, { puestoId: id(202), usuarioIdTitular: B.id, usuarioIdsTrabajadores: [A.id] });
    await expect(registrar.ejecutar(PB, { tipo: 'INGRESO', cantidad: 1 }, A)).rejects.toThrow(ErrorProhibido);
  });
});
