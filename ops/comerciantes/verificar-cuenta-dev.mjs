#!/usr/bin/env node
/**
 * SOLO LECTURA sobre `mercado_dev` (guarda base-desarrollo: 127.0.0.1:55434/mercado_dev). Muestra el estado de una
 * cuenta para seguir el alta de un comerciante real paso a paso: vínculo con Supabase, rol, perfil comercial, puestos,
 * productos, inventario y pedidos recibidos. No imprime el correo completo ni identificadores de Supabase.
 *
 *   cd backend && node ../ops/comerciantes/verificar-cuenta-dev.mjs <correo>
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { exigirBaseDesarrollo } = await import(new URL('../../backend/scripts/base-desarrollo.mjs', import.meta.url).href);
const pg = createRequire(join(raiz, 'backend', 'package.json'))('pg');
const correo = String(process.argv[2] ?? '').trim().toLowerCase();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
  console.error('Uso: verificar-cuenta-dev.mjs <correo>');
  process.exitCode = 2;
} else {
  const local = readFileSync(join(raiz, 'backend', '.env.postgres-local'), 'utf8').match(/^DEV_DATABASE_URL=(.*)$/m)?.[1]?.trim();
  const db = new pg.Client({ connectionString: exigirBaseDesarrollo(process.env.DEV_DATABASE_URL || local) });
  await db.connect();
  try {
    await db.query('begin transaction read only');
    const oculto = correo.replace(/^(.).*(@.*)$/, '$1***$2');
    const u = (await db.query(`select id, rol::text rol, estado::text estado, "authId" is not null vinculado, "authId" like 'd3e000%' demo from usuarios where email = $1`, [correo])).rows[0];
    if (!u) {
      console.log(`${oculto}: sin vincular en mercado_dev (paso 2 del procedimiento).`);
    } else {
      const c = (await db.query(`select id, "nombreComercial" nombre, estado::text estado from comerciantes where "usuarioId" = $1`, [u.id])).rows[0];
      const puestos = c ? (await db.query(`select id, codigo, estado::text estado from puestos where "comercianteId" = $1 order by codigo`, [c.id])).rows : [];
      const ids = puestos.map((p) => p.id);
      const cuenta = async (sql) => (ids.length ? (await db.query(sql, [ids])).rows[0].n : 0);
      console.table([{
        cuenta: oculto,
        identidad: u.demo ? 'DEMOSTRACIÓN (no es Supabase)' : u.vinculado ? 'Supabase (vinculada)' : 'sin identidad',
        rol: u.rol, estado: u.estado,
        comercio: c ? `${c.nombre} (${c.estado})` : '—',
        puestos: puestos.map((p) => `${p.codigo} (${p.estado})`).join(', ') || '—',
        productos_publicados: await cuenta(`select count(*)::int n from productos where "puestoId" = any($1::uuid[]) and estado = 'PUBLICADO'`),
        con_foto: await cuenta(`select count(distinct p.id)::int n from productos p join producto_imagenes i on i."productoId" = p.id where p."puestoId" = any($1::uuid[])`),
        movimientos_stock: await cuenta(`select count(*)::int n from movimientos_inventario m join inventarios i on i.id = m.inventario_id where i.puesto_id = any($1::uuid[])`),
        pedidos_recibidos: await cuenta(`select count(*)::int n from subpedidos where puesto_id = any($1::uuid[])`),
      }]);
      if (u.rol === 'ADMINISTRADOR') console.log('Cuenta con permisos GLOBALES de administración.');
    }
  } finally {
    await db.query('rollback').catch(() => {});
    await db.end();
  }
}
