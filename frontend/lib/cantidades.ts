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

// ───── Entrada de mercadería en cajas, sacos, cientos, kg o la unidad del producto ─────
//
// El comerciante cuenta como recibe la mercadería; el servidor siempre recibe la cantidad TOTAL en la unidad de venta del
// producto. Las cajas y los sacos no tienen un tamaño fijo, así que se pregunta cuánto trae cada uno.

export type FormaEntrada = "BASE" | "CIENTO" | "KILO" | "CAJA" | "SACO";

export interface OpcionEntrada {
  clave: FormaEntrada;
  /** Texto del botón: «Unidades», «Kg», «Cientos», «Cajas», «Sacos». */
  etiqueta: string;
  /** Cajas y sacos piden además cuánto trae cada uno. */
  contenedor: boolean;
}

const CON_CIENTO = new Set(["UNIDAD", "DOCENA", "MANOJO", "PAQUETE"]);
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Formas de contar disponibles según la unidad de venta del producto (la primera es la unidad del propio producto). */
export function opcionesDeEntrada(unidad: string | null | undefined): OpcionEntrada[] {
  const base = unidad === "GRAMO" ? "Gramos" : mayuscula(nombreUnidadPlural(unidad) || "unidades");
  const opciones: OpcionEntrada[] = [{ clave: "BASE", etiqueta: base, contenedor: false }];
  if (unidad === "GRAMO") opciones.push({ clave: "KILO", etiqueta: "Kg", contenedor: false });
  if (unidad && CON_CIENTO.has(unidad)) opciones.push({ clave: "CIENTO", etiqueta: "Cientos", contenedor: false });
  opciones.push({ clave: "CAJA", etiqueta: "Cajas", contenedor: true }, { clave: "SACO", etiqueta: "Sacos", contenedor: true });
  return opciones;
}

/** «Cantidad en cajas», «Cantidad en kg»… para el campo principal. */
export function etiquetaEntrada(forma: FormaEntrada, unidad: string | null | undefined): string {
  if (forma === "BASE") return etiquetaCantidad(unidad);
  return `Cantidad en ${forma === "CIENTO" ? "cientos" : forma === "KILO" ? "kg" : forma === "CAJA" ? "cajas" : "sacos"}`;
}

/** «Cada caja trae (unidades)», «Cada saco trae (kg)». */
export const etiquetaContenido = (forma: FormaEntrada, unidad: string | null | undefined) =>
  `Cada ${forma === "SACO" ? "saco" : "caja"} trae (${nombreUnidadPlural(unidad) || "unidades"})`;

export type ResultadoEntrada = { ok: true; total: number; detalle: string } | { ok: false; mensaje: string };

/**
 * Convierte lo que escribe la persona en la cantidad total en la unidad de venta del producto.
 * Cientos = 100 · kg (en productos por gramo) = 1000 · caja/saco = cantidad × lo que trae cada uno.
 * `detalle` explica la cuenta para mostrarla antes de guardar («2 cajas × 50 unidades»).
 */
export function convertirEntrada(texto: string, forma: FormaEntrada, contenido: string, unidad: string | null | undefined, maximo = 1_000_000): ResultadoEntrada {
  if (forma === "BASE") {
    const r = leerCantidad(texto, unidad, { maximo });
    return r.ok ? { ok: true, total: r.valor, detalle: "" } : r;
  }
  if (forma === "KILO") {
    const kg = leerCantidad(texto, "KILOGRAMO", { maximo: maximo / 1000 });
    if (!kg.ok) return kg;
    const gramos = Math.round(kg.valor * 1000);
    if (gramos < 1) return { ok: false, mensaje: "La cantidad mínima es 1 gramo (0.001 kg)." };
    return { ok: true, total: gramos, detalle: `${textoNumero(kg.valor)} kg` };
  }
  // Cientos, cajas y sacos se cuentan de uno en uno: no hay media caja.
  const n = leerCantidad(texto, "UNIDAD", { maximo });
  if (!n.ok) return n;
  const nombre = forma === "CIENTO" ? "cientos" : forma === "CAJA" ? (n.valor === 1 ? "caja" : "cajas") : n.valor === 1 ? "saco" : "sacos";
  if (forma === "CIENTO") {
    const total = n.valor * 100;
    return total > maximo ? { ok: false, mensaje: `La cantidad no puede superar ${maximo}.` } : { ok: true, total, detalle: `${textoNumero(n.valor)} ${n.valor === 1 ? "ciento" : "cientos"}` };
  }
  if (contenido.trim() === "") return { ok: false, mensaje: `Escriba cuántas ${nombreUnidadPlural(unidad) || "unidades"} trae cada ${forma === "SACO" ? "saco" : "caja"}.` };
  const c = leerCantidad(contenido, unidad, { maximo });
  if (!c.ok) return { ok: false, mensaje: `Lo que trae cada ${forma === "SACO" ? "saco" : "caja"}: ${c.mensaje.charAt(0).toLowerCase()}${c.mensaje.slice(1)}` };
  const total = Math.round(n.valor * c.valor * ESCALA) / ESCALA;
  if (total > maximo) return { ok: false, mensaje: `La cantidad total no puede superar ${maximo}.` };
  return { ok: true, total, detalle: `${textoNumero(n.valor)} ${nombre} × ${formatearCantidad(c.valor, unidad)}` };
}
