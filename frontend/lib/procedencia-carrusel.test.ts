import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fotoDeCategoria } from "@/components/tienda/FotoCategoria";

/**
 * Medios del carrusel (`public/carrusel`): cada video y su póster tienen procedencia verificable, licencia admitida (sin
 * «SA»), se rotulan como ilustrativos y su crédito es visible en la interfaz; la huella detecta una sustitución posterior.
 * Fotos de categoría (`public/categorias`): existen y pesan poco; su origen queda registrado (los derechos los confirma el
 * responsable del proyecto).
 */
const CARRUSEL = join(process.cwd(), "public", "carrusel");
const LICENCIA_ADMITIDA = /^(CC0( 1\.0)?|Public domain|Dominio público|CC BY [1-4]\.0)$/;
const sha = (ruta: string) => createHash("sha256").update(readFileSync(ruta)).digest("hex");

interface Entrada {
  archivo: string;
  archivoWebm: string;
  poster: string;
  autor: string;
  licencia: string;
  paginaOrigen: string;
  ilustrativo: boolean;
  segundos: number;
  sha256: string;
  sha256Webm: string;
  sha256Poster: string;
}
const procedencia = JSON.parse(readFileSync(join(CARRUSEL, "procedencia.json"), "utf8")) as Entrada[];
const inicio = readFileSync(join(process.cwd(), "components/inicio/escenarios.ts"), "utf8");

describe("procedencia de los videos del carrusel", () => {
  it("cada archivo de public/carrusel tiene entrada, y no hay entradas de archivos inexistentes", () => {
    const esperados = procedencia.flatMap((e) => [e.archivo, e.archivoWebm, e.poster]).sort();
    const reales = readdirSync(CARRUSEL).filter((f) => f !== "procedencia.json").sort();
    expect(reales).toEqual(esperados);
  });

  it.each(procedencia.map((e) => [e.archivo, e] as const))("%s: licencia admitida, autor, origen https, ilustrativo y huellas vigentes", (_n, e) => {
    expect(e.licencia).toMatch(LICENCIA_ADMITIDA);
    expect(e.licencia).not.toMatch(/SA/);
    expect(e.autor.trim()).not.toBe("");
    expect(e.paginaOrigen).toMatch(/^https:\/\/commons\.wikimedia\.org\//);
    expect(e.ilustrativo).toBe(true);
    expect(sha(join(CARRUSEL, e.archivo))).toBe(e.sha256);
    expect(sha(join(CARRUSEL, e.archivoWebm))).toBe(e.sha256Webm);
    expect(sha(join(CARRUSEL, e.poster))).toBe(e.sha256Poster);
  });

  it.each(procedencia.map((e) => [e.archivo, e] as const))("%s: ligero (≤ 2,5 MB), corto (≤ 15 s) y su crédito aparece en los escenarios de la portada", (_n, e) => {
    for (const f of [e.archivo, e.archivoWebm]) expect(statSync(join(CARRUSEL, f)).size).toBeLessThanOrEqual(2.5 * 1024 * 1024);
    expect(e.segundos).toBeLessThanOrEqual(15);
    expect(inicio).toContain(e.paginaOrigen);
  });
});

describe("fotos de categoría", () => {
  const claves = ["todas", "abarrotes", "carnes", "frutas", "lacteos", "granos", "pescados", "tuberculos", "verduras", "hortalizas", "huevos", "panaderia", "otra"] as const;
  it.each(claves)("%s: apunta a una foto que existe y pesa ≤ 60 KB", (clave) => {
    const ruta = join(process.cwd(), "public", fotoDeCategoria(clave));
    expect(existsSync(ruta)).toBe(true);
    expect(statSync(ruta).size).toBeLessThanOrEqual(60 * 1024);
  });
  it("su procedencia está registrada y aclara que no son fotos de productos ni de puestos", () => {
    const e = JSON.parse(readFileSync(join(process.cwd(), "public", "categorias", "procedencia.json"), "utf8")) as { archivos: string[]; uso: string }[];
    const registrados = e.flatMap((x) => x.archivos).sort();
    const reales = readdirSync(join(process.cwd(), "public", "categorias")).filter((f) => f.endsWith(".webp")).sort();
    expect(registrados).toEqual(reales);
    expect(e[0]!.uso).toMatch(/No son fotograf[ií]as de los productos ni de los puestos/);
  });
});
