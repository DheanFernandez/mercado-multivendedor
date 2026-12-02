import { describe, expect, it } from 'vitest';
import { Rol, type Actor } from '../../../../shared/domain/actor.js';
import { ErrorDeValidacion, ErrorProhibido } from '../../../../shared/domain/errors.js';
import { Comerciante } from '../../domain/comerciante.entity.js';
import { AsignacionNoEncontradaError, PuestoNoEncontradoError, UsuarioNoEncontradoParaComercianteError, UsuarioNoEsTrabajadorError } from '../../domain/errors.js';
import { Puesto } from '../../domain/puesto.entity.js';
import type { ComercianteRepository, PuestoRepository, UsuarioConsultaPort } from '../ports/ports.js';
import { ObtenerPuesto } from './gestion-merchants.use-cases.js';
import { ListarPuestos, ObtenerPuestoParaProductos } from './puestos.use-cases.js';
import { AsignacionesEnMemoria } from './test-doubles.js';
import { AsignarTrabajador, ListarIdsPuestosDeTrabajador, ListarTrabajadoresDePuesto, RetirarTrabajador } from './trabajadores.use-cases.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const admin: Actor = { id: id(1), rol: Rol.ADMINISTRADOR };
const cliente: Actor = { id: id(2), rol: Rol.CLIENTE };
const ana: Actor = { id: id(10), rol: Rol.COMERCIANTE };
const beto: Actor = { id: id(11), rol: Rol.COMERCIANTE };
const teo: Actor = { id: id(20), rol: Rol.TRABAJADOR_PUESTO };
const PUESTO_A = id(301);
const PUESTO_B = id(302);

function escenario() {
  const comerciantes = [
    Comerciante.crear({ id: id(201), usuarioId: ana.id, nombreComercial: 'Frutas Ana' }),
    Comerciante.crear({ id: id(202), usuarioId: beto.id, nombreComercial: 'Verduras Beto' }),
  ];
  const puestos = [
    Puesto.crear({ id: PUESTO_A, comercianteId: id(201), codigo: 'A-1', nombre: 'Frutas' }),
    Puesto.crear({ id: PUESTO_B, comercianteId: id(202), codigo: 'B-1', nombre: 'Verduras' }),
  ];
  const repoC: ComercianteRepository = {
    async guardar() {},
    async buscarPorId(i) { return comerciantes.find((c) => c.id === i) ?? null; },
    async buscarPorUsuarioId(u) { return comerciantes.find((c) => c.usuarioId === u) ?? null; },
    async listar() { return comerciantes; },
  };
  const repoP: PuestoRepository = {
    async guardar() {},
    async buscarPorId(i) { return puestos.find((p) => p.id === i) ?? null; },
    async listarOperativos() { return puestos; },
    async listar({ comercianteId }) { return puestos.filter((p) => !comercianteId || p.comercianteId === comercianteId); },
  };
  const tabla: Record<string, { id: string; rol: Rol; activo: boolean }> = {
    [teo.id]: { id: teo.id, rol: Rol.TRABAJADOR_PUESTO, activo: true },
    [cliente.id]: { id: cliente.id, rol: Rol.CLIENTE, activo: true },
    [ana.id]: { id: ana.id, rol: Rol.COMERCIANTE, activo: true },
    [id(21)]: { id: id(21), rol: Rol.TRABAJADOR_PUESTO, activo: false },
  };
  const usuarios: UsuarioConsultaPort = { async obtenerResumen(u) { return tabla[u] ?? null; } };
  const asignaciones = new AsignacionesEnMemoria();
  return {
    asignaciones,
    asignar: new AsignarTrabajador(asignaciones, repoP, usuarios),
    retirar: new RetirarTrabajador(asignaciones),
    listar: new ListarTrabajadoresDePuesto(asignaciones, repoP, repoC),
    listarPuestos: new ListarPuestos(repoP, repoC, asignaciones),
    obtenerPuesto: new ObtenerPuesto(repoP, repoC, asignaciones),
    paraProductos: new ObtenerPuestoParaProductos(repoP, repoC, asignaciones),
    idsDeTrabajador: new ListarIdsPuestosDeTrabajador(asignaciones),
  };
}

describe('AsignarTrabajador y RetirarTrabajador (roles, Fase 3)', () => {
  it('el administrador asigna un TRABAJADOR_PUESTO activo; la operación es idempotente y registra quién asignó', async () => {
    const e = escenario();
    const a = await e.asignar.ejecutar(PUESTO_A, teo.id, admin);
    expect(a).toMatchObject({ puestoId: PUESTO_A, usuarioId: teo.id, asignadoPorId: admin.id });
    await expect(e.asignar.ejecutar(PUESTO_A, teo.id, { ...admin, id: id(3) })).resolves.toEqual(a);
    expect(e.asignaciones.filas).toHaveLength(1);
    expect(await e.idsDeTrabajador.ejecutar(teo.id)).toEqual([PUESTO_A]);
  });

  it.each([[cliente], [ana], [beto], [teo]])('solo el administrador asigna o retira %#', async (actor) => {
    const e = escenario();
    await expect(e.asignar.ejecutar(PUESTO_A, teo.id, actor)).rejects.toBeInstanceOf(ErrorProhibido);
    await e.asignar.ejecutar(PUESTO_A, teo.id, admin);
    await expect(e.retirar.ejecutar(PUESTO_A, teo.id, actor)).rejects.toBeInstanceOf(ErrorProhibido);
    expect(e.asignaciones.filas).toHaveLength(1);
  });

  it('rechaza usuarios que no son trabajadores activos, puestos inexistentes e identificadores inválidos', async () => {
    const e = escenario();
    await expect(e.asignar.ejecutar(PUESTO_A, cliente.id, admin)).rejects.toBeInstanceOf(UsuarioNoEsTrabajadorError);
    await expect(e.asignar.ejecutar(PUESTO_A, ana.id, admin)).rejects.toBeInstanceOf(UsuarioNoEsTrabajadorError);
    await expect(e.asignar.ejecutar(PUESTO_A, id(21), admin)).rejects.toBeInstanceOf(UsuarioNoEsTrabajadorError);
    await expect(e.asignar.ejecutar(PUESTO_A, id(99), admin)).rejects.toBeInstanceOf(UsuarioNoEncontradoParaComercianteError);
    await expect(e.asignar.ejecutar(id(999), teo.id, admin)).rejects.toBeInstanceOf(PuestoNoEncontradoError);
    await expect(e.asignar.ejecutar('x', teo.id, admin)).rejects.toBeInstanceOf(ErrorDeValidacion);
    expect(e.asignaciones.filas).toHaveLength(0);
  });

  it('retirar elimina la asignación y falla si no existía', async () => {
    const e = escenario();
    await e.asignar.ejecutar(PUESTO_A, teo.id, admin);
    await e.retirar.ejecutar(PUESTO_A, teo.id, admin);
    expect(e.asignaciones.filas).toHaveLength(0);
    await expect(e.retirar.ejecutar(PUESTO_A, teo.id, admin)).rejects.toBeInstanceOf(AsignacionNoEncontradaError);
  });
});

describe('ListarTrabajadoresDePuesto', () => {
  it('el administrador y el comerciante titular consultan; otro comerciante, el cliente y el trabajador no', async () => {
    const e = escenario();
    await e.asignar.ejecutar(PUESTO_A, teo.id, admin);
    expect((await e.listar.ejecutar(PUESTO_A, admin)).map((a) => a.usuarioId)).toEqual([teo.id]);
    expect((await e.listar.ejecutar(PUESTO_A, ana)).map((a) => a.usuarioId)).toEqual([teo.id]);
    for (const actor of [beto, cliente, teo]) await expect(e.listar.ejecutar(PUESTO_A, actor)).rejects.toBeInstanceOf(ErrorProhibido);
    // A quien no es titular no se le revela si el puesto existe.
    await expect(e.listar.ejecutar(id(999), ana)).rejects.toBeInstanceOf(ErrorProhibido);
    await expect(e.listar.ejecutar(id(999), admin)).rejects.toBeInstanceOf(PuestoNoEncontradoError);
  });
});

describe('Visibilidad de puestos para el trabajador', () => {
  it('lista y consulta solo sus puestos asignados', async () => {
    const e = escenario();
    expect(await e.listarPuestos.ejecutar(teo)).toEqual([]);
    await e.asignar.ejecutar(PUESTO_A, teo.id, admin);
    expect((await e.listarPuestos.ejecutar(teo)).map((p) => p.codigo)).toEqual(['A-1']);
    await expect(e.obtenerPuesto.ejecutar(PUESTO_A, teo)).resolves.toMatchObject({ codigo: 'A-1' });
    await expect(e.obtenerPuesto.ejecutar(PUESTO_B, teo)).rejects.toBeInstanceOf(ErrorProhibido);
    await expect(e.listarPuestos.ejecutar(teo, { comercianteId: id(202) })).rejects.toBeInstanceOf(ErrorProhibido);
  });

  it('la API interna informa los trabajadores asignados para autorizar en otros módulos', async () => {
    const e = escenario();
    await e.asignar.ejecutar(PUESTO_A, teo.id, admin);
    expect((await e.paraProductos.ejecutar(PUESTO_A))?.usuarioIdsTrabajadores).toEqual([teo.id]);
    expect((await e.paraProductos.ejecutar(PUESTO_B))?.usuarioIdsTrabajadores).toEqual([]);
  });
});
