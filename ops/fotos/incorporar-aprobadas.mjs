#!/usr/bin/env node
/**
 * Incorpora a la DEMOSTRACIÓN local las fotos que el responsable APROBÓ en `revision-candidatas.html`.
 *
 *   node ops/fotos/incorporar-aprobadas.mjs <decisiones.json>             # simulación: no usa la red ni escribe
 *   node ops/fotos/incorporar-aprobadas.mjs <decisiones.json> --escribir  # descarga, convierte y registra
 *   cd backend && npm run db:dev:fotos                                    # asocia (solo mercado_dev)
 *
 * `decisiones.json` es el texto que exporta la página de revisión. Solo se procesan las candidatas con decisión
 * «aprobada» y como máximo UNA por producto. Por cada una:
 *  1. vuelve a comprobar la licencia y el autor con la API de Wikimedia Commons (si la licencia cambió, la descarta);
 *  2. descarga una versión de 1600 px y guarda el SHA-1 del original que publica Commons;
 *  3. encuadra 4:3 (1200 × 900), convierte a WebP sin metadatos y comprueba que pese ≤ 2 MB;
 *  4. escribe `frontend/public/demo/productos/<slug>.webp` y su entrada en `procedencia.json` (`ilustrativa: true`).
 * Nunca escribe en Supabase Storage ni en ninguna base de datos. Las fotos de demostración no se versionan.
 */
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { PRODUCTOS, generarSlug } = await import(pathToFileURL(join(raiz, 'backend', 'scripts', 'demo', 'datos-demo.mjs')).href);
const { ARCHIVO_PROCEDENCIA, CARPETA_FOTOS, LICENCIA_ADMITIDA, MAX_BYTES_FOTO, archivoFoto, leerProcedencia, motivoNoWebp, motivoSinProcedencia } =
  await import(pathToFileURL(join(raiz, 'backend', 'scripts', 'demo', 'fotos-demo.mjs')).href);

const [rutaDecisiones, modo] = process.argv.slice(2);
if (!rutaDecisiones || !existsSync(rutaDecisiones) || (modo && modo !== '--escribir')) {
  console.error('Uso: incorporar-aprobadas.mjs <decisiones.json> [--escribir]');
  process.exit(2);
}
const escribir = modo === '--escribir';
const html = readFileSync(join(raiz, 'ops', 'fotos', 'revision-candidatas.html'), 'utf8');
const CANDIDATAS = JSON.parse(html.slice(html.indexOf('const CANDIDATAS = ') + 19, html.indexOf(';\nconst CLAVE')));
const decisiones = JSON.parse(readFileSync(rutaDecisiones, 'utf8'));
const aprobadas = decisiones.filter((d) => d.decision === 'aprobada').map((d) => ({ d, c: CANDIDATAS.find((c) => c.id === d.id) }));

const filas = [];
const porProducto = new Map();
for (const { d, c } of aprobadas) {
  if (!c || c.archivo !== d.archivo) { filas.push({ id: d.id, resultado: 'DESCARTADA', motivo: 'no coincide con la página de revisión' }); continue; }
  porProducto.set(c.producto, [...(porProducto.get(c.producto) ?? []), c]);
}
const carpeta = join(raiz, CARPETA_FOTOS);
const procedencia = leerProcedencia(carpeta);
const UA = { 'User-Agent': 'MercadoMultivendedor-demo/1.0 (incorporacion local de fotos aprobadas)' };
const normalizar = (l) => String(l ?? '').replace(/<[^>]+>/g, '').trim().replace(/^Public Domain$/i, 'Public domain');
const sharp = escribir ? createRequire(join(raiz, 'frontend', 'package.json'))('sharp') : null;
if (escribir) mkdirSync(carpeta, { recursive: true });

for (const [producto, lista] of porProducto) {
  if (lista.length > 1) { filas.push({ producto, resultado: 'DESCARTADA', motivo: `${lista.length} aprobadas para el mismo producto: deje solo una` }); continue; }
  const c = lista[0];
  const demo = PRODUCTOS.find((p) => p.nombre === producto);
  if (!demo) { filas.push({ producto, resultado: 'DESCARTADA', motivo: 'no es un producto de la demostración' }); continue; }
  const archivo = archivoFoto(generarSlug(demo.nombre));
  if (!escribir) { filas.push({ producto, candidata: c.id, archivo, licencia: c.licencia, resultado: 'PREVISTA (simulación)' }); continue; }
  try {
    const titulo = `File:${decodeURIComponent(c.pagina.split('/wiki/File:')[1])}`;
    const api = `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|sha1|extmetadata&iiurlwidth=1600&titles=${encodeURIComponent(titulo)}`;
    const info = Object.values((await (await fetch(api, { headers: UA })).json()).query.pages)[0].imageinfo[0];
    const licencia = normalizar(info.extmetadata?.LicenseShortName?.value);
    const autor = normalizar(info.extmetadata?.Artist?.value) || c.autor;
    if (licencia !== c.licencia || !LICENCIA_ADMITIDA.test(licencia)) throw new Error(`la licencia en Commons es «${licencia}», no «${c.licencia}»`);
    const original = Buffer.from(await (await fetch(info.thumburl ?? info.url, { headers: UA })).arrayBuffer());
    const webp = await sharp(original).rotate().resize(1200, 900, { fit: 'cover', position: 'attention' }).webp({ quality: 82 }).toBuffer();
    const motivo = motivoNoWebp(webp) ?? (webp.length > MAX_BYTES_FOTO ? 'supera 2 MB' : null);
    if (motivo) throw new Error(motivo);
    writeFileSync(join(carpeta, archivo), webp);
    const entrada = {
      archivo, producto, licencia, autor, paginaOrigen: c.pagina, ilustrativa: true,
      sha1OriginalCommons: info.sha1, cambios: 'Reducida, encuadrada 4:3 (1200 × 900) y convertida a WebP sin metadatos',
      aprobadaEn: new Date().toISOString().slice(0, 10), sha256: createHash('sha256').update(webp).digest('hex'),
    };
    const i = procedencia.findIndex((e) => e.archivo === archivo);
    if (i >= 0) procedencia[i] = entrada; else procedencia.push(entrada);
    const verificacion = motivoSinProcedencia(procedencia, archivo, webp);
    if (verificacion) throw new Error(verificacion);
    filas.push({ producto, candidata: c.id, archivo, licencia, kb: Math.round(webp.length / 1024), resultado: 'INCORPORADA' });
  } catch (e) {
    filas.push({ producto, candidata: c.id, resultado: 'DESCARTADA', motivo: e instanceof Error ? e.message : String(e) });
  }
}
if (escribir) writeFileSync(join(carpeta, ARCHIVO_PROCEDENCIA), `${JSON.stringify(procedencia, null, 2)}\n`);
console.table(filas.length ? filas : [{ resultado: 'No hay candidatas aprobadas en el archivo de decisiones.' }]);
if (escribir && filas.some((f) => f.resultado === 'INCORPORADA')) console.log('Siguiente paso: cd backend && npm run db:dev:fotos');
