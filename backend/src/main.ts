import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { problemasConfiguracionProduccion } from './shared/config/validar-produccion.js';
import { montarDocumentacionOpenApi } from './shared/http/openapi/montar.js';

async function bootstrap() {
  const problemas = problemasConfiguracionProduccion(process.env);
  if (problemas.length > 0) {
    // En producción no se arranca con una configuración insegura (p. ej. el emisor de tokens local de las pruebas).
    throw new Error(['Configuración de producción inválida:', ...problemas.map((p) => `- ${p}`)].join('\n'));
  }
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Cabeceras mínimas de endurecimiento: sin huella del framework y sin rastreo de tipos de contenido.
  app.disable('x-powered-by');
  app.use((_req: unknown, res: { setHeader: (k: string, v: string) => void }, next: () => void) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  // CORS restringido al frontend; sin FRONTEND_URL no se habilita ningún origen cruzado.
  const frontend = process.env.FRONTEND_URL;
  if (frontend) {
    app.enableCors({ origin: frontend.replace(/\/+$/, ''), methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'], allowedHeaders: ['Authorization', 'Content-Type'] });
  }
  montarDocumentacionOpenApi(app); // Swagger UI en /api/docs y JSON en /api/docs-json (spec 005)
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
