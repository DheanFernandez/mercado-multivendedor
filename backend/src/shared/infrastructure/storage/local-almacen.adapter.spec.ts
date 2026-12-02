import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { problemasConfiguracionProduccion } from '../../config/validar-produccion.js';
import { LocalAlmacenAdapter, elegirAlmacen } from './local-almacen.adapter.js';

const P = '3f6c2a1e-9b7d-4c3e-8a2f-1d2e3f4a5b6c';
const I = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(32, 1)]);

describe('LocalAlmacenAdapter (almacenamiento local de desarrollo)', () => {
  let dir: string;
  let afuera: string;
  let a: LocalAlmacenAdapter;
  const crear = (extra: Record<string, string> = {}) =>
    new LocalAlmacenAdapter(new ConfigService({ ALMACEN_LOCAL_DIR: dir, ALMACEN_LOCAL_URL: 'http://localhost:3100/almacen-local', ALMACEN_URL_PUBLICA: 'http://localhost:3002', ...extra }));

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'almacen-local-'));
    afuera = await mkdtemp(join(tmpdir(), 'almacen-afuera-'));
    a = crear();
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
    await rm(afuera, { recursive: true, force: true });
  });

  it('guarda una subida en <producto>/<imagen>.<ext> con el contenido exacto y expone su URL', async () => {
    await a.subir(`${P}/${I}.webp`, webp, 'image/webp');
    expect(await readFile(join(dir, P, `${I}.webp`))).toEqual(webp);
    expect(a.urlPublica(`${P}/${I}.webp`)).toBe(`http://localhost:3100/almacen-local/${P}/${I}.webp`);
  });

  it('nunca sobrescribe un archivo existente', async () => {
    await a.subir(`${P}/${I}.webp`, webp, 'image/webp');
    await expect(a.subir(`${P}/${I}.webp`, Buffer.from('otro'), 'image/webp')).rejects.toThrow(/ya existe/);
    expect(await readFile(join(dir, P, `${I}.webp`))).toEqual(webp);
  });

  it.each([
    ['recorrido de directorios', `../${I}.webp`],
    ['ruta absoluta', `/${P}/${I}.webp`],
    ['foto de demostración', 'demo/productos/palta-fuerte.webp'],
    ['barra invertida', `${P}\\..\\${I}.webp`],
    ['extensión no admitida', `${P}/${I}.svg`],
    ['nombre que no es UUID', `${P}/package.json`],
  ])('rechaza %s', async (_n, ruta) => {
    await expect(a.subir(ruta, webp, 'image/webp')).rejects.toThrow();
    expect(await readdir(dir)).toEqual([]);
  });

  it('valida tipo, extensión y tamaño (defensa en profundidad)', async () => {
    await expect(a.subir(`${P}/${I}.webp`, webp, 'text/html')).rejects.toThrow(/JPEG, PNG o WebP/);
    await expect(a.subir(`${P}/${I}.png`, webp, 'image/webp')).rejects.toThrow(/JPEG, PNG o WebP/);
    await expect(a.subir(`${P}/${I}.webp`, Buffer.alloc(0), 'image/webp')).rejects.toThrow(/2 MB/);
    await expect(a.subir(`${P}/${I}.webp`, Buffer.alloc(2 * 1024 * 1024 + 1), 'image/webp')).rejects.toThrow(/2 MB/);
    expect(await readdir(dir)).toEqual([]);
  });

  it('elimina solo subidas (idempotente) y nunca archivos de demostración ni de fuera', async () => {
    await a.subir(`${P}/${I}.webp`, webp, 'image/webp');
    await a.eliminar(`${P}/${I}.webp`);
    await a.eliminar(`${P}/${I}.webp`);
    expect(await readdir(dir)).toEqual([]); // también quitó la carpeta vacía del producto
    const ajeno = join(afuera, 'no-tocar.txt');
    await writeFile(ajeno, 'x');
    await a.eliminar('demo/productos/palta-fuerte.webp');
    await a.eliminar(`../${afuera.split(/[\\/]/).pop()}/no-tocar.txt`);
    expect((await stat(ajeno)).isFile()).toBe(true);
  });

  it('las fotos de demostración se siguen sirviendo desde el frontend; las rutas peligrosas no tienen URL', () => {
    expect(a.urlPublica('demo/productos/palta-fuerte.webp')).toBe('http://localhost:3002/demo/productos/palta-fuerte.webp');
    for (const r of ['../x.webp', '/etc/passwd', 'https://evil.test/x.webp', 'a//b.webp']) expect(a.urlPublica(r)).toBeNull();
  });

  it('exige un directorio absoluto y una URL pública válida', async () => {
    await expect(crear({ ALMACEN_LOCAL_DIR: 'relativo/almacen' }).subir(`${P}/${I}.webp`, webp, 'image/webp')).rejects.toThrow(/absoluta/);
    expect(crear({ ALMACEN_LOCAL_URL: 'javascript:alert(1)' }).urlPublica(`${P}/${I}.webp`)).toBeNull();
    expect(crear({ ALMACEN_LOCAL_URL: 'http://u:p@localhost/x' }).urlPublica(`${P}/${I}.webp`)).toBeNull();
  });
});

describe('Producción: el almacenamiento local está prohibido', () => {
  it('elegirAlmacen: Supabase por defecto; local solo fuera de producción; en producción lanza', () => {
    expect(elegirAlmacen('development', undefined, 'supabase', 'local')).toBe('supabase');
    expect(elegirAlmacen('development', '  ', 'supabase', 'local')).toBe('supabase');
    expect(elegirAlmacen('development', 'C:/almacen', 'supabase', 'local')).toBe('local');
    expect(elegirAlmacen(undefined, 'C:/almacen', 'supabase', 'local')).toBe('local');
    expect(() => elegirAlmacen('production', 'C:/almacen', 'supabase', 'local')).toThrow(/no se admite en producción/);
  });

  it('la validación de arranque de producción rechaza ALMACEN_LOCAL_DIR', () => {
    const problemas = problemasConfiguracionProduccion({ NODE_ENV: 'production', ALMACEN_LOCAL_DIR: 'C:/almacen' });
    expect(problemas.join(' ')).toMatch(/ALMACEN_LOCAL_DIR no se admite en producción/);
    expect(problemasConfiguracionProduccion({ NODE_ENV: 'development', ALMACEN_LOCAL_DIR: 'C:/almacen' })).toEqual([]);
  });
});
