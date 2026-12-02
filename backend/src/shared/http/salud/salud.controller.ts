import { Controller, Get, HttpException, HttpStatus, Inject } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { Public } from '../actor.js';

/** Zonas horarias aceptadas para la sesión de PostgreSQL. */
export const ZONAS_UTC = ['UTC', 'Etc/UTC', 'GMT', 'Etc/GMT', 'Universal', 'Zulu'];

/**
 * Salud del servicio para el proveedor de alojamiento (health check de Render) y la supervisión básica. Público y sin
 * datos sensibles: indica si la API responde y si la base de datos acepta consultas (máx. 3 s).
 *
 * También exige que la sesión de PostgreSQL esté en UTC: `@prisma/adapter-pg` 7 descarta el desfase horario al leer
 * `timestamptz` y envía las fechas sin desfase, de modo que con otra zona las fechas se desplazan y la expiración de
 * pedidos se adelanta o retrasa. Supabase usa UTC; una base con otra zona responde 503 y el despliegue no se da por bueno.
 * 200 → todo bien; 503 → la base no responde o su zona horaria no es UTC.
 */
@Public()
@Controller('api/v1/salud')
export class SaludController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get()
  async comprobar() {
    const inicio = Date.now();
    let zona: string | undefined;
    try {
      const filas = (await Promise.race([
        this.prisma.$queryRaw<{ zona: string }[]>`SELECT current_setting('TimeZone') AS zona`,
        new Promise((_, rechazar) => setTimeout(() => rechazar(new Error('tiempo agotado')), 3000)),
      ])) as { zona: string }[];
      zona = filas[0]?.zona;
    } catch {
      throw new HttpException({ estado: 'degradado', baseDatos: 'sin respuesta' }, HttpStatus.SERVICE_UNAVAILABLE);
    }
    if (!zona || !ZONAS_UTC.includes(zona)) {
      throw new HttpException({ estado: 'degradado', baseDatos: 'zona horaria distinta de UTC' }, HttpStatus.SERVICE_UNAVAILABLE);
    }
    return { estado: 'ok', baseDatos: 'ok', latenciaMs: Date.now() - inicio };
  }
}
