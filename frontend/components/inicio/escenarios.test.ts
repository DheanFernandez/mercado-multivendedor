import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MENSAJES_VERIFICADOS, MENSAJES_VISTA_PREVIA, elegirMensajes } from "@/components/inicio/escenarios";

/**
 * Las imágenes de vista previa (autoría y licencia sin verificar) NUNCA llegan a producción, no se versionan y no inventan
 * autores ni licencias. El conjunto verificado (videos de dominio público e imágenes CC BY) es el único desplegable.
 */
const raiz = process.cwd();
const registro = JSON.parse(readFileSync(join(raiz, "public", "escenarios-preview", "procedencia.json"), "utf8")) as {
  estado: string;
  aviso: string;
  imagenes: { archivo: string; autoria: string; licencia: string; verificada: boolean; enCarrusel: boolean; sha256: string }[];
};

describe("elección del conjunto de escenarios", () => {
  it("en desarrollo y en pruebas usa la vista previa; en producción, NUNCA (aunque se pida con la variable)", () => {
    expect(elegirMensajes({ NODE_ENV: "development" })).toBe(MENSAJES_VISTA_PREVIA);
    expect(elegirMensajes({ NODE_ENV: "test" })).toBe(MENSAJES_VISTA_PREVIA);
    expect(elegirMensajes({ NODE_ENV: "production" })).toBe(MENSAJES_VERIFICADOS);
    expect(elegirMensajes({ NODE_ENV: "production", NEXT_PUBLIC_VISTA_PREVIA_FOTOS: "1" })).toBe(MENSAJES_VERIFICADOS);
  });
  it("en desarrollo se puede apagar la vista previa con NEXT_PUBLIC_VISTA_PREVIA_FOTOS=0", () => {
    expect(elegirMensajes({ NODE_ENV: "development", NEXT_PUBLIC_VISTA_PREVIA_FOTOS: "0" })).toBe(MENSAJES_VERIFICADOS);
  });
  it("el conjunto de producción no referencia ninguna imagen de vista previa", () => {
    expect(JSON.stringify(MENSAJES_VERIFICADOS)).not.toContain("escenarios-preview");
  });
});

describe("escenarios de vista previa", () => {
  it("son seis, solo imágenes estáticas (sin video), con texto alternativo y sin promociones", () => {
    expect(MENSAJES_VISTA_PREVIA.map((m) => m.titulo)).toEqual(["Frutas frescas", "Puesto de frutas", "Verduras frescas", "Frutas de calidad", "Variedad de productos", "Menestras y granos"]);
    for (const m of MENSAJES_VISTA_PREVIA) {
      expect(m.medio.tipo).toBe("imagen");
      expect(m.medio.alt.length).toBeGreaterThan(20);
      expect(m.titulo + m.texto).not.toMatch(/\d+\s?%|descuento|oferta|promoci|gratis|S\/\s?\d/i);
    }
  });
  it("cada una tiene encuadre para móvil y escritorio (object-position válido) y marca de autoría pendiente", () => {
    for (const m of MENSAJES_VISTA_PREVIA) {
      if (m.medio.tipo !== "imagen") throw new Error("se esperaba imagen");
      expect(m.medio.encuadre?.movil).toMatch(/^\d{1,3}% \d{1,3}%$/);
      expect(m.medio.encuadre?.escritorio).toMatch(/^\d{1,3}% \d{1,3}%$/);
      expect("pendiente" in m.medio.credito).toBe(true);
    }
  });
});

describe("procedencia de las imágenes de vista previa", () => {
  it("el registro declara que está SIN VERIFICAR y no inventa autores ni licencias", () => {
    expect(registro.estado).toBe("SIN VERIFICAR");
    expect(registro.aviso).toMatch(/SOLO vista previa local/);
    for (const i of registro.imagenes) {
      expect(i.sha256).toMatch(/^[0-9a-f]{64}$/);
      if (!i.verificada) {
        expect(i.autoria).toBe("Sin verificar");
        expect(i.licencia).toBe("Sin verificar");
      }
    }
  });
  it("cada imagen del carrusel figura en el registro y las dos de referencia (04 y 05) NO están integradas", () => {
    const enRegistro = registro.imagenes.filter((i) => i.enCarrusel).map((i) => i.archivo).sort();
    const usadas = MENSAJES_VISTA_PREVIA.map((m) => (m.medio.tipo === "imagen" ? m.medio.src.split("/").pop() : "")).sort();
    expect(usadas).toEqual(enRegistro);
    for (const i of registro.imagenes.filter((x) => /^0[45]-/.test(x.archivo))) expect(i.enCarrusel).toBe(false);
  });
  it("las imágenes están fuera de Git (solo se versiona el registro): nunca llegan a un despliegue", () => {
    const g = readFileSync(join(raiz, ".gitignore"), "utf8");
    expect(g).toContain("/public/escenarios-preview/*");
    expect(g).toContain("!/public/escenarios-preview/procedencia.json");
    expect(g).not.toMatch(/^!\/public\/escenarios-preview\/.*\.webp/m);
  });
});

describe("versión productiva: los recursos del carrusel existen y no salen de carpetas ignoradas por Git", () => {
  const rutas = MENSAJES_VERIFICADOS.flatMap((m) => (m.medio.tipo === "video" ? [...m.medio.fuentes.map((f) => f.src), m.medio.poster] : [m.medio.src]));
  // Carpetas de public/ que Git ignora (se leen del propio .gitignore): lo que viva ahí no existe en el CI ni en Vercel.
  const ignoradas = [...readFileSync(join(raiz, ".gitignore"), "utf8").matchAll(/^\/public\/([^/\s]+)\/\*$/gm)].map((m) => m[1]!);

  it("hay recursos productivos y el .gitignore declara las carpetas locales conocidas", () => {
    expect(rutas.length).toBeGreaterThanOrEqual(4);
    expect(ignoradas).toEqual(expect.arrayContaining(["escenarios-preview"]));
    expect(ignoradas).not.toContain("categorias"); // las ilustraciones de categoría sí se versionan y se despliegan
  });
  it.each(rutas)("%s existe en public/", (ruta) => {
    expect(existsSync(join(raiz, "public", ruta))).toBe(true);
  });
  it.each(rutas)("%s no está en una carpeta ignorada por Git", (ruta) => {
    expect(ignoradas).not.toContain(ruta.split("/")[1]);
  });
});
