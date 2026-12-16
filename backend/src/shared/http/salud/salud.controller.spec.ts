import { HttpException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import type { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { SaludController } from './salud.controller.js';

const con = (respuesta: () => Promise<unknown>) => new SaludController({ $queryRaw: respuesta } as unknown as PrismaService);
const estado = async (c: SaludController) => c.comprobar().then(() => 200, (e: HttpException) => [e.getStatus(), e.getResponse()]);

describe('salud de la API', () => {
  it('200 si la base responde y su sesión está en UTC', async () => {
    expect(await con(async () => [{ zona: 'UTC' }]).comprobar()).toMatchObject({ estado: 'ok', baseDatos: 'ok' });
    expect(await estado(con(async () => [{ zona: 'Etc/UTC' }]))).toBe(200);
  });

  it('503 si la zona horaria no es UTC (el adaptador de Prisma desplazaría las fechas y la expiración de pedidos)', async () => {
    expect(await estado(con(async () => [{ zona: 'America/Bogota' }]))).toEqual([503, { estado: 'degradado', baseDatos: 'zona horaria distinta de UTC' }]);
  });

  it('503 si la base no responde', async () => {
    expect(await estado(con(async () => { throw new Error('ECONNREFUSED'); }))).toEqual([503, { estado: 'degradado', baseDatos: 'sin respuesta' }]);
  });
});
