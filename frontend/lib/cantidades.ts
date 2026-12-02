/**
 * Cantidades de mercadería con la unidad real del producto (kg, manojos, unidades…).
 *
 * Peso y volumen (kilogramo, litro) admiten hasta 3 decimales (0.25, 1.75, 10.5); las demás unidades, solo enteros.
 * La suma y la resta se hacen en milésimas enteras: la interfaz nunca acumula error de coma flotante. El servidor es
 * quien valida y calcula de verdad; estas funciones solo dan formato y avisan antes de enviar.
 */
const FRACCIONABLES = new Set(["KILOGRAMO", "LITRO"]);

export const esFraccionable = (unidad: string | null | undefined) => !!unidad && FRACCIONABLES.has(unidad);

/** Máximo de decimales admitido por el servidor (NUMERIC(12,3)). */
export const DECIMALES = 3;

const ESCALA = 1000;

/** Nombre de la unidad en singular y plural, y abreviatura cuando existe (con el número delante: «35.5 kg», «20 manojos»). */
const NOMBRES: Record<string, { uno: string; varios: string }> = {
  UNIDAD: { uno: "unidad", varios: "unidades" },
  KILOGRAMO: { uno: "kg", varios: "kg" },
  GRAMO: { uno: "g", varios: "g" },
  LITRO: { uno: "L", varios: "L" },
  DOCENA: { uno: "docena", varios: "docenas" },
  MANOJO: { uno: "manojo", varios: "manojos" },
  PAQUETE: { uno: "paquete", varios: "paquetes" },
};

/** Texto de un número con sus decimales significativos (35.5, 40, 1.75) y punto decimal, como el resto de la aplicación. */
export function textoNumero(n: number): string {
  if (!Number.isFinite(n)) return "0";
  const t = (Math.round(n * ESCALA) / ESCALA).toFixed(DECIMALES).replace(/\.?0+$/, "");
  return t === "" || t === "-" ? "0" : t;
}

/** «35.5 kg», «20 manojos», «1 manojo». Sin unidad conocida, solo el número. */
export function formatearCantidad(n: number, unidad: string | null | undefined): string {
  const nombre = unidad ? NOMBRES[unidad] : undefined;
  const texto = textoNumero(n);
  if (!nombre) return texto;
  return `${texto} ${Math.abs(n) === 1 ? nombre.uno : nombre.varios}`;
}

/** Variación con signo explícito para el historial: «+10.5 kg», «−4.5 kg». */
export function formatearVariacion(n: number, unidad: string | null | undefined): string {
  const base = formatearCantidad(Math.abs(n), unidad);
  return n > 0 ? `+${base}` : n < 0 ? `−${base}` : base;
}

/** «Cantidad en kg», «Cantidad en manojos», «Cantidad en unidades». */
export function etiquetaCantidad(unidad: string | null | undefined): string {
  const nombre = unidad ? NOMBRES[unidad] : undefined;
  return nombre ? `Cantidad en ${nombre.varios}` : "Cantidad";
}

/** Texto corto de la unidad para junto a un campo: «kg», «manojos». */
export function nombreUnidadPlural(unidad: string | null | undefined): string {
  return (unidad && NOMBRES[unidad]?.varios) || "";
}

/** Ejemplo de cantidad para el campo (placeholder y ayuda). */
export const ejemploCantidad = (unidad: string | null | undefined) => (esFraccionable(unidad) ? "Ej.: 0.25, 1.5 o 10.5" : "Ej.: 5, 12 o 30");

/** Paso de los botones − y + del cliente: un cuarto de kilo o litro; una unidad entera en el resto. */
export const pasoCantidad = (unidad: string | null | undefined) => (esFraccionable(unidad) ? 0.25 : 1);

/** Menor cantidad que se ofrece con los botones (se puede escribir cualquier valor con hasta 3 decimales). */
export const cantidadMinima = (unidad: string | null | undefined) => (esFraccionable(unidad) ? 0.25 : 1);

export type ResultadoNumero = { ok: true; valor: number } | { ok: false; mensaje: string };

/**
 * Interpreta lo que escribe la persona: acepta coma o punto decimal («10,5», «10.5»), sin separadores de miles. Rechaza más de
 * 3 decimales y, en unidades indivisibles, cualquier fracción. `permitirNegativa` solo para correcciones.
 */
export function leerCantidad(texto: string, unidad: string | null | undefined, { permitirNegativa = false, maximo = 1_000_000 } = {}): ResultadoNumero {
  const t = texto.trim().replace(",", ".");
  if (t === "") return { ok: false, mensaje: "Escriba la cantidad." };
  if (!/^-?\d+(\.\d+)?$/.test(t) || (t.startsWith("-") && !permitirNegativa)) {
    return { ok: false, mensaje: esFraccionable(unidad) ? "Escriba un número mayor que cero, por ejemplo 1.5." : "Escriba un número entero mayor que cero, sin decimales." };
  }
  const decimales = t.includes(".") ? t.split(".")[1]!.length : 0;
  if (decimales > DECIMALES) return { ok: false, mensaje: `Use como máximo ${DECIMALES} decimales (por ejemplo 0.25 o 1.75).` };
  const valor = Number(t);
  if (valor === 0) return { ok: false, mensaje: "La cantidad no puede ser cero." };
  if (!esFraccionable(unidad) && !Number.isInteger(valor)) return { ok: false, mensaje: `Este producto se vende por ${NOMBRES[unidad ?? ""]?.varios ?? "unidades"} completas: no admite decimales.` };
  if (Math.abs(valor) > maximo) return { ok: false, mensaje: `La cantidad no puede superar ${maximo}.` };
  return { ok: true, valor };
}

/** Suma exacta (en milésimas) de dos cantidades: 0.1 + 0.2 = 0.3. */
export const sumarCantidades = (a: number, b: number) => Math.round((Math.round(a * ESCALA) + Math.round(b * ESCALA))) / ESCALA;
export const restarCantidades = (a: number, b: number) => sumarCantidades(a, -b);
