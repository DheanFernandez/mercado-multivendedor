/**
 * Expira UNA vez los pedidos no recogidos cuyo plazo venció y libera su stock reservado. Respaldo de la expiración
 * periódica de la API (p. ej. un Render Cron Job cada 5 minutos): es idempotente y seguro a la vez que la API, porque
 * cada expiración bloquea su fila. Usa las mismas clases que la API (módulo completo de Nest, sin servidor HTTP).
 * Uso:  npm run build && npm run pedidos:expirar   (con una base remota exige NODE_ENV=production)
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { ExpirarPedidosVencidos } from '../modules/orders/application/use-cases/gestion-pedidos.use-cases.js';
import { problemasConfiguracionProduccion } from '../shared/config/validar-produccion.js';

// backend/.env apunta a producción: desde un equipo de desarrollo, una base remota solo se acepta con NODE_ENV=production
// (el cron del alojamiento). Así no se expiran pedidos reales por accidente.
const REMOTA = /supabase|pooler|neon\.tech|amazonaws|render\.com|railway/i;
if (REMOTA.test(process.env['DATABASE_URL'] ?? '') && process.env['NODE_ENV'] !== 'production') {
  console.error('ABORTADO: DATABASE_URL apunta a una base remota y NODE_ENV no es «production». Use la base local o el cron del alojamiento.');
  process.exit(1);
}
const problemas = problemasConfiguracionProduccion(process.env);
if (problemas.length > 0) {
  console.error(['Configuración de producción inválida:', ...problemas.map((p) => `- ${p}`)].join('\n'));
  process.exit(1);
}
const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
try {
  let total = 0;
  for (let vuelta = 0; vuelta < 20; vuelta++) {
    const { expirados } = await app.get(ExpirarPedidosVencidos).ejecutar(100);
    total += expirados;
    if (expirados < 100) break; // no quedan lotes completos
  }
  console.log(`Pedidos de puesto expirados: ${total}.`);
  process.exitCode = 0;
} catch (e) {
  console.error(`La expiración falló: ${e instanceof Error ? e.message : 'error desconocido'}`);
  process.exitCode = 1;
} finally {
  await app.close();
}
