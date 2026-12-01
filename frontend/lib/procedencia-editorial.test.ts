import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Fotografías editoriales (spec 007 · CA-UI-13 · CA-RD-13): toda imagen de `public/editorial/` tiene procedencia
 * verificable, licencia admitida (CC0, dominio público o CC BY sin «SA»), se rotula como ilustrativa y su crédito se
 * muestra en la interfaz. La huella del archivo derivado detecta una sustitución posterior de la imagen.
 */
const CARPETA = join(process.cwd(), "public", "editorial");
const LICENCIA_ADMITIDA = /^(CC0( 1\.0)?|Public domain|Dominio público|CC BY [1-4]\.0)$/;

interface Entrada {
  archivo: string;
  autor: string;
  licencia: string;
  urlLicencia?: string;
  paginaOrigen: string;
  sha256Original: string;
  sha256Archivo: string;
  ilustrativa: boolean;
}

const procedencia = JSON.parse(readFileSync(join(CARPETA, "procedencia.json"), "utf8")) as Entrada[];
const imagenes = readdirSync(CARPETA).filter((f) => /\.(webp|jpe?g|png|avif)$/i.test(f));
const fuentesUi = ["components/auth/ui.tsx", "components/inicio/InicioVista.tsx", "components/tienda/BannerPrincipal.tsx"].map((f) => readFileSync(join(process.cwd(), f), "utf8")).join("\n");

describe("procedencia de las fotografías editoriales (CA-UI-13)", () => {
  it("cada imagen de public/editorial tiene una entrada, y no hay entradas de archivos inexistentes", () => {
    expect(imagenes.length).toBeGreaterThan(0);
    expect(procedencia.map((e) => e.archivo).sort()).toEqual([...imagenes].sort());
  });

  it.each(procedencia.map((e) => [e.archivo, e] as const))("%s: licencia admitida, autor, origen https y marcada como ilustrativa", (_archivo, e) => {
    expect(e.licencia).toMatch(LICENCIA_ADMITIDA);
    expect(e.licencia).not.toMatch(/SA/);
    expect(e.autor.trim()).not.toBe("");
    expect(e.paginaOrigen).toMatch(/^https:\/\//);
    expect(e.ilustrativa).toBe(true);
    expect(e.sha256Original).toMatch(/^[0-9a-f]{64}$/);
  });

  it.each(procedencia.map((e) => [e.archivo, e] as const))("%s: el archivo no cambió desde que se registró (huella SHA-256)", (archivo, e) => {
    expect(createHash("sha256").update(readFileSync(join(CARPETA, archivo))).digest("hex")).toBe(e.sha256Archivo);
  });

  it.each(procedencia.map((e) => [e.archivo, e] as const))("%s: la interfaz muestra su crédito (autor y licencia)", (_archivo, e) => {
    expect(fuentesUi).toContain(e.autor);
    expect(fuentesUi).toContain(e.licencia);
  });
});
