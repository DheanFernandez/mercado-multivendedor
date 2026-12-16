import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Medios del carrusel (`public/carrusel`): cada video y su póster tienen procedencia verificable, licencia admitida (sin
 * «SA»), se rotulan como ilustrativos y su crédito es visible en la interfaz; la huella detecta una sustitución posterior.
 * Ilustraciones de categoría (`public/categorias`): las aportó el responsable del proyecto y autorizó su publicación; se
 * versionan con su registro de procedencia (autor y licencia de terceros no registrados) y una huella que detecta sustituciones.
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

describe("ilustraciones de categoría: versionadas, registradas y con huella vigente", () => {
  const raiz = process.cwd();
  const dir = join(raiz, "public", "categorias");
  const registro = JSON.parse(readFileSync(join(dir, "procedencia.json"), "utf8")) as { archivos: string[]; licencia: string; observacion: string; uso: string; sha256: Record<string, string> }[];
  const registrados = registro.flatMap((x) => x.archivos);
  const enDisco = readdirSync(dir).filter((f) => f.endsWith(".webp")).sort();

  it("el registro describe las ilustraciones, quién autorizó su publicación y que no son fotos de productos ni de puestos", () => {
    expect(registrados.length).toBeGreaterThan(0);
    expect(new Set(registrados).size).toBe(registrados.length);
    for (const f of registrados) expect(f).toMatch(/^[a-z]+\.webp$/);
    expect(registro[0]!.licencia).toMatch(/autorizada por el responsable/i);
    expect(registro[0]!.licencia).toMatch(/no registrados/i);
    expect(registro[0]!.observacion).toMatch(/ilustraciones, no fotograf/i);
    expect(registro[0]!.uso).toMatch(/No son fotograf[ií]as de los productos ni de los puestos/);
  });

  it("cada imagen registrada existe, no falta ninguna en el registro y su huella coincide (detecta una sustitución)", () => {
    expect([...registrados].sort()).toEqual(enDisco);
    for (const f of registrados) expect(sha(join(dir, f)), f).toBe(registro[0]!.sha256[f]);
  });

  it("pesan poco (≤ 60 KB) para no frenar la portada", () => {
    for (const f of enDisco) expect(statSync(join(dir, f)).size, f).toBeLessThanOrEqual(60 * 1024);
  });

  it("se versionan: el .gitignore ya no las excluye (llegan a Vercel con el resto del repositorio)", () => {
    expect(readFileSync(join(raiz, ".gitignore"), "utf8")).not.toContain("/public/categorias");
  });

  it("el código solo nombra /categorias/ desde fotosCategoria.ts (un único mapa de archivos)", () => {
    const fuentes = ["app", "components", "lib"].flatMap((d) =>
      (readdirSync(join(raiz, d), { recursive: true }) as string[])
        .map((f) => `${d}/${f.split(sep).join("/")}`)
        .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.(ts|tsx)$/.test(f)),
    );
    const nombran = fuentes.filter((f) => /["'`]\/categorias\//.test(readFileSync(join(raiz, f), "utf8")));
    expect(nombran).toEqual(["components/tienda/fotosCategoria.ts"]);
  });
});
