import { mkdir, rm, rmdir, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AlmacenArchivos } from '../../application/ports/almacen-archivos.port.js';
import { ErrorDeValidacion, ErrorServicioNoDisponible } from '../../domain/errors.js';

/** Ruta de subida generada por el servidor: `<productoId>/<imagenId>.<ext>` (dos UUID). Ninguna otra se escribe ni se borra. */
export const RUTA_SUBIDA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;
const EXTENSION_POR_MIME: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_BYTES = 2 * 1024 * 1024;
/** Prefijo con el que la API sirve los archivos locales (main.ts). */
export const PREFIJO_ALMACEN_LOCAL = '/almacen-local';

/** Origen http(s) sin credenciales, consulta ni fragmento (puede llevar ruta base); si no, null. */
function urlSegura(valor: string | undefined): string | null {
  const v = valor?.trim();
  if (!v) return null;
  try {
    const u = new URL(v);
    if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.username || u.password || v.includes('?') || v.includes('#')) return null;
    return `${u.origin}${u.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

/**
 * Almacenamiento en DISCO LOCAL para desarrollo (`mercado_dev`): permite probar la subida, consulta y eliminación de
 * fotografías desde el panel sin Supabase Storage ni claves de servicio. Se activa con `ALMACEN_LOCAL_DIR` y está
 * PROHIBIDO en producción (StorageModule y la validación de arranque lo impiden).
 *
 * - Autorización y validación de negocio (titular del puesto, firma real JPEG/PNG/WebP, ≤ 2 MB, procedencia y SHA-256):
 *   las hace el caso de uso, igual que con Supabase. Aquí se repiten como defensa en profundidad tipo, extensión y tamaño.
 * - Solo escribe y borra rutas de subida generadas por el servidor (`RUTA_SUBIDA`), dentro de `ALMACEN_LOCAL_DIR` y sin
 *   sobrescribir: nunca toca fotos de demostración, código ni archivos de otro producto.
 * - Lectura: la API sirve el directorio en `/almacen-local/` (`ALMACEN_LOCAL_URL` es su URL pública). Las rutas que no
 *   son subidas (fotos de demostración `demo/productos/…`) se siguen sirviendo desde `ALMACEN_URL_PUBLICA` (frontend).
 */
@Injectable()
export class LocalAlmacenAdapter implements AlmacenArchivos {
  constructor(@Inject(ConfigService) private readonly config: ConfigService) {}

  private get directorio(): string {
    const d = this.config.get<string>('ALMACEN_LOCAL_DIR')?.trim();
    if (!d || !isAbsolute(d)) throw new ErrorServicioNoDisponible('ALMACEN_LOCAL_DIR debe ser una ruta absoluta.');
    return resolve(d);
  }

  /** Ruta física de una subida, comprobando que queda DENTRO del directorio. */
  private destino(ruta: string): string {
    if (typeof ruta !== 'string' || !RUTA_SUBIDA.test(ruta)) throw new ErrorDeValidacion('Ruta de archivo no válida.');
    const base = this.directorio;
    const fisica = resolve(join(base, ...ruta.split('/')));
    if (!fisica.startsWith(base + sep)) throw new ErrorDeValidacion('Ruta de archivo no válida.');
    return fisica;
  }

  async subir(ruta: string, contenido: Buffer, tipoMime: string): Promise<void> {
    const fisica = this.destino(ruta);
    const extension = EXTENSION_POR_MIME[tipoMime];
    if (!extension || !ruta.endsWith(`.${extension}`)) throw new ErrorDeValidacion('Solo se admiten imágenes JPEG, PNG o WebP.');
    if (!Buffer.isBuffer(contenido) || contenido.length === 0 || contenido.length > MAX_BYTES) throw new ErrorDeValidacion('La imagen debe pesar entre 1 byte y 2 MB.');
    try {
      await mkdir(dirname(fisica), { recursive: true });
      await writeFile(fisica, contenido, { flag: 'wx' }); // `wx`: falla si ya existe (nunca sobrescribe)
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new ErrorServicioNoDisponible('El archivo ya existe en el almacenamiento local.');
      throw new ErrorServicioNoDisponible('No se pudo guardar la imagen en el almacenamiento local.');
    }
  }

  async eliminar(ruta: string): Promise<void> {
    if (typeof ruta !== 'string' || !RUTA_SUBIDA.test(ruta)) return; // fotos de demostración u otras: nunca se borran aquí
    const fisica = this.destino(ruta);
    await rm(fisica, { force: true });
    await rmdir(dirname(fisica)).catch(() => undefined); // la carpeta del producto, solo si quedó vacía
  }

  urlPublica(ruta: string): string | null {
    if (typeof ruta !== 'string' || ruta.includes('..') || ruta.startsWith('/') || ruta.includes('//') || /^[a-z]+:/i.test(ruta)) return null;
    if (RUTA_SUBIDA.test(ruta)) {
      const base = urlSegura(this.config.get<string>('ALMACEN_LOCAL_URL'));
      return base ? `${base}/${ruta}` : null;
    }
    const estatico = urlSegura(this.config.get<string>('ALMACEN_URL_PUBLICA'));
    return estatico ? `${estatico}/${ruta}` : null;
  }
}

/**
 * Elige el adaptador: local solo si `ALMACEN_LOCAL_DIR` está definido y NO es producción. En producción con
 * `ALMACEN_LOCAL_DIR` la API se niega a arrancar (además de la guarda de validar-produccion.ts).
 */
export function elegirAlmacen<T>(nodeEnv: string | undefined, dirLocal: string | undefined, supabase: T, local: T): T {
  if (!dirLocal?.trim()) return supabase;
  if (nodeEnv === 'production') throw new Error('ALMACEN_LOCAL_DIR no se admite en producción: las fotos se guardan en Supabase Storage.');
  return local;
}
