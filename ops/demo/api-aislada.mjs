/**
 * API de PRUEBAS DE NAVEGADOR sobre la base AISLADA `mercado_test` (127.0.0.1:55433|55434), con sus propios datos mínimos.
 *
 * Existe para correr Playwright con la API y PostgreSQL REALES SIN tocar `mercado_dev` (que puede contener productos, usuarios
 * y pedidos reales del comerciante). Crea de forma idempotente, con ids propios (prefijo `a15f0000`):
 *   - categorías Frutas y Verduras;
 *   - un cliente, un comerciante con su puesto (DEMO-A1), un administrador y un trabajador asignado a ese puesto;
 *   - un segundo comerciante con otro puesto (DEMO-B2) y un producto publicado «Papa» con existencias (para probar el 403).
 * Las sesiones se firman en la prueba con el secreto efímero E2E_JWT_SECRET (emisor local; no contacta Supabase ni crea cuentas).
 *
 * Guarda: solo `mercado_test` local (la misma de las pruebas de base de datos); rechaza Supabase, mercado_dev y todo lo demás.
 *
 * Uso (desde backend/, con `npm run build` hecho): E2E_JWT_SECRET=… node ../ops/demo/api-aislada.mjs --puerto 3121 --frontend http://localhost:3221
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { exigirBaseAislada } from '../../backend/scripts/base-aislada.mjs';

const aqui = dirname(fileURLToPath(import.meta.url));
const backend = join(aqui, '..', '..', 'backend');
const requerir = createRequire(join(backend, 'package.json'));

const EMISOR_LOCAL = 'http://127.0.0.1:54399';
const AUTH = {
  cliente: 'd3e000c1-0000-4000-8000-000000000001',
  comerciante: 'd3e000c2-0000-4000-8000-000000000001',
  admin: 'd3e000ca-0000-4000-8000-000000000001',
  trabajador: 'd3e000cb-0000-4000-8000-000000000001',
  otro: 'd3e000cc-0000-4000-8000-000000000001',
};
const ID = (n) => `a15f0000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const opcion = (nombre, porDefecto) => {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 ? process.argv[i + 1] : porDefecto;
};

/** TEST_DATABASE_URL, o backend/.env.postgres-local (ignorado por Git) si no está en el entorno. */
function urlDePruebas() {
  let url = process.env.TEST_DATABASE_URL;
  if (!url && existsSync(join(backend, '.env.postgres-local'))) {
    url = readFileSync(join(backend, '.env.postgres-local'), 'utf8').split(/\r?\n/).find((l) => l.startsWith('TEST_DATABASE_URL='))?.slice('TEST_DATABASE_URL='.length);
  }
  return exigirBaseAislada(url);
}

async function sembrar(url) {
  const { PrismaClient } = await import(pathToFileURL(join(backend, 'dist', 'generated', 'prisma', 'client.js')).href);
  const { PrismaPg } = requerir('@prisma/adapter-pg');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 2 }) });
  try {
    for (const [slug, nombre] of [['frutas', 'Frutas'], ['verduras', 'Verduras']]) {
      await prisma.categoria.upsert({ where: { slug }, update: { activa: true }, create: { nombre, slug } });
    }
    const usuario = (n, rol, authId, nombre) =>
      prisma.usuario.upsert({
        where: { id: ID(n) },
        update: { rol, estado: 'ACTIVO', authId },
        create: { id: ID(n), email: `a15f-${n}@prueba.test`, nombres: nombre, apellidos: 'Prueba', rol, estado: 'ACTIVO', authId },
      });
    await usuario(1, 'CLIENTE', AUTH.cliente, 'Cliente');
    await usuario(2, 'COMERCIANTE', AUTH.comerciante, 'Comerciante');
    await usuario(3, 'ADMINISTRADOR', AUTH.admin, 'Administrador');
    await usuario(4, 'TRABAJADOR_PUESTO', AUTH.trabajador, 'Trabajador');
    await usuario(5, 'COMERCIANTE', AUTH.otro, 'Otro comerciante');
    const comerciante = (n, usuarioId, nombre) =>
      prisma.comerciante.upsert({ where: { id: ID(n) }, update: { estado: 'ACTIVO' }, create: { id: ID(n), usuarioId, nombreComercial: nombre } });
    await comerciante(10, ID(2), 'Comerciante de prueba A');
    await comerciante(11, ID(5), 'Comerciante de prueba B');
    const puesto = (n, comercianteId, codigo) =>
      prisma.puesto.upsert({ where: { id: ID(n) }, update: { estado: 'ACTIVO' }, create: { id: ID(n), comercianteId, codigo, nombre: `Puesto ${codigo}` } });
    await puesto(20, ID(10), 'DEMO-A1');
    await puesto(21, ID(11), 'DEMO-B2');
    await prisma.puestoTrabajador.upsert({
      where: { puestoId_usuarioId: { puestoId: ID(20), usuarioId: ID(4) } },
      update: {},
      create: { puestoId: ID(20), usuarioId: ID(4), asignadoPorId: ID(3) },
    });
    const cat = await prisma.categoria.findUniqueOrThrow({ where: { slug: 'verduras' } });
    await prisma.producto.upsert({
      where: { id: ID(30) },
      update: { estado: 'PUBLICADO' },
      create: { id: ID(30), puestoId: ID(21), categoriaId: cat.id, nombre: 'Papa amarilla', precio: '3.50', unidadVenta: 'KILOGRAMO', estado: 'PUBLICADO' },
    });
    await prisma.inventario.upsert({ where: { productoId: ID(30) }, update: {}, create: { productoId: ID(30), puestoId: ID(21), stockFisico: '50.000' } });
  } finally {
    await prisma.$disconnect();
  }
}

const secreto = process.env.E2E_JWT_SECRET ?? '';
if (secreto.length < 32) throw new Error('Defina E2E_JWT_SECRET (al menos 32 caracteres) para firmar las sesiones locales de prueba.');
const url = urlDePruebas();
const puerto = opcion('puerto', '3121');
const frontend = opcion('frontend', 'http://localhost:3221');
if (!existsSync(join(backend, 'dist', 'main.js'))) throw new Error('No existe backend/dist/main.js: ejecute «npm run build» en backend/.');

await sembrar(url);

const hijo = spawn(process.execPath, ['--enable-source-maps', 'dist/main'], {
  cwd: backend,
  stdio: 'inherit',
  env: {
    ...process.env,
    DATABASE_URL: url,
    DIRECT_URL: url,
    PORT: String(puerto),
    FRONTEND_URL: frontend,
    SUPABASE_URL: EMISOR_LOCAL,
    SUPABASE_JWT_SECRET: secreto,
    SUPABASE_SERVICE_ROLE_KEY: '',
    SUPABASE_ANON_KEY: '',
    MERCADOPAGO_ACCESS_TOKEN: '',
    MERCADOPAGO_WEBHOOK_SECRET: '',
    ALMACEN_URL_PUBLICA: frontend,
    PEDIDOS_RESERVA_MINUTOS: '1440',
    PEDIDOS_EXPIRACION_SEGUNDOS: '60',
    NODE_ENV: 'development',
    ALMACEN_LOCAL_DIR: join(backend, '.almacen-local-aislado'),
    ALMACEN_LOCAL_URL: `http://localhost:${puerto}/almacen-local`,
  },
});
console.log(`\nAPI AISLADA en http://127.0.0.1:${puerto} → mercado_test local (datos mínimos propios; no usa mercado_dev). Ctrl+C para detenerla.`);
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => hijo.kill());
hijo.on('exit', (c) => process.exit(c ?? 0));
