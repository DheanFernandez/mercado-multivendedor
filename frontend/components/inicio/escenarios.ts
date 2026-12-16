import type { CreditoPendiente, MedioBanner, MensajeBanner } from "@/components/tienda/BannerPrincipal";

/**
 * Medios del carrusel con licencia verificada (frontend/public/carrusel y /editorial, cada uno con su procedencia.json;
 * spec 007, CA-UI-13). Son ilustrativos: no son fotos ni videos de los puestos de esta plataforma.
 */
const DOMINIO_PUBLICO = "Dominio público";
/** Los dos videos son fragmentos de la misma toma de 1920 × 1080 (public/carrusel/procedencia.json). */
const ORIGEN_VIDEOS = "https://commons.wikimedia.org/wiki/File:Supermarket_Grocery_Products_(13083756734).webm";
/** WebM (VP9) primero y MP4 (H.264) después: cada navegador usa el primero que reproduce. */
const FUENTES = (nombre: string) => [
  { src: `/carrusel/${nombre}.webm`, type: 'video/webm; codecs="vp9"' },
  { src: `/carrusel/${nombre}.mp4`, type: 'video/mp4; codecs="avc1.640028"' },
];
export const MEDIOS: Record<"frescura" | "comerciantes" | "temporada" | "hogar", MedioBanner> = {
  frescura: {
    tipo: "video",
    fuentes: FUENTES("frescura"),
    poster: "/carrusel/frescura.webp",
    alt: "Coles de Bruselas, calabacines y vainitas apilados en una exhibición de verduras frescas",
    credito: { autor: "USDAgov", licencia: DOMINIO_PUBLICO, url: ORIGEN_VIDEOS },
  },
  comerciantes: {
    tipo: "video",
    fuentes: FUENTES("comerciantes"),
    poster: "/carrusel/comerciantes.webp",
    alt: "Berenjenas moradas y blancas, de cerca, en una exhibición de verduras",
    credito: { autor: "USDAgov", licencia: DOMINIO_PUBLICO, url: ORIGEN_VIDEOS },
  },
  temporada: {
    tipo: "imagen",
    src: "/editorial/banner-temporada.webp",
    alt: "Rabanitos, cebollas de rama y verduras de hoja ordenados en un puesto de mercado",
    credito: { autor: "Shixart1985", licencia: "CC BY 2.0", url: "https://commons.wikimedia.org/wiki/File:Radishes_and_spring_onions_displayed_for_sale_at_a_market_produce_stall.jpg" },
  },
  hogar: {
    tipo: "imagen",
    src: "/editorial/banner-hogar.webp",
    alt: "Puesto de mercado con pimientos, rabanitos, berenjenas, pepinos y manzanas ordenados por tipo",
    credito: { autor: "Shixart1985", licencia: "CC BY 2.0", url: "https://commons.wikimedia.org/wiki/File:Produce_stand_displays_vegetables_and_fruit_at_an_indoor_market.jpg" },
  },
};

/** Conjunto con licencia verificada (el único que puede desplegarse): dos videos sin sonido y dos imágenes fijas. */
export const MENSAJES_VERIFICADOS: MensajeBanner[] = [
  { titulo: "Frescura del mercado", texto: "Frutas, verduras y más, tal como se ven en los puestos.", medio: MEDIOS.frescura },
  { titulo: "Comerciantes locales", texto: "Compra directo a quienes atienden cada puesto del mercado.", medio: MEDIOS.comerciantes },
  { titulo: "Productos de temporada", texto: "Descubre lo que los puestos tienen disponible.", medio: MEDIOS.temporada },
  { titulo: "Del mercado a tu hogar", texto: "Arma tu pedido, recógelo en el puesto y paga al recoger.", medio: MEDIOS.hogar },
];


// ───── Vista previa con imágenes aportadas (autoría y licencia SIN verificar) ─────

/** Aviso que acompaña a cada imagen sin licencia verificada: nunca se presenta como foto de un puesto ni con autor inventado. */
const SIN_VERIFICAR: CreditoPendiente = { pendiente: "Imagen ilustrativa · autoría por confirmar (vista previa)" };

const PREVIA = (archivo: string, alt: string, encuadre: { movil: string; escritorio: string }): MedioBanner => ({
  tipo: "imagen",
  src: `/escenarios-preview/${archivo}.webp`,
  alt,
  credito: SIN_VERIFICAR,
  encuadre,
});

/**
 * Seis escenarios fotográficos estáticos (los dos primeros, frutas, los aportó el responsable el 02/12/2026). Varias fotos son verticales y el marco es apaisado: el encuadre (punto de
 * enfoque vertical por tamaño de pantalla) deja visibles los productos principales en lugar de centrar a ciegas.
 * Los archivos están en `public/escenarios-preview/` (ignorada por Git; registro en su `procedencia.json`).
 */
export const MENSAJES_VISTA_PREVIA: MensajeBanner[] = [
  {
    titulo: "Frutas frescas",
    texto: "Paltas, mangos, uvas, manzanas y cítricos.",
    medio: PREVIA("07-frutas-mesa-madera", "Paltas, mangos, uvas, manzanas, guayaba, naranjas y limones sobre una mesa de madera", { movil: "72% 50%", escritorio: "50% 58%" }),
  },
  {
    titulo: "Puesto de frutas",
    texto: "Plátanos, uvas, manzanas y naranjas a la vista.",
    medio: PREVIA("08-puesto-frutas-luz", "Puesto de mercado con plátanos, manzanas, uvas, naranjas y paltas bajo una luz cálida", { movil: "66% 88%", escritorio: "50% 92%" }),
  },
  {
    titulo: "Verduras frescas",
    texto: "Hortalizas y verduras de hoja, directo de los puestos del mercado.",
    medio: PREVIA("01-verduras-frescas", "Puesto de mercado con coliflores, zanahorias, pimientos rojos, pepinos y verduras de hoja", { movil: "50% 62%", escritorio: "50% 62%" }),
  },
  {
    titulo: "Frutas de calidad",
    texto: "Frutas de colores para elegir en los puestos.",
    medio: PREVIA("02-frutas-mercado", "Puesto de frutas con plátanos, arándanos, sandía, paltas, manzanas verdes y naranjas", { movil: "50% 58%", escritorio: "50% 62%" }),
  },
  {
    titulo: "Variedad de productos",
    texto: "Arma tu canasta con productos de varios puestos.",
    medio: PREVIA("03-canasta-variedad", "Canasta de mimbre rodeada de verduras, frutas y hongos: coliflor, brócoli, tomates, uvas, plátanos y choclo", { movil: "50% 55%", escritorio: "50% 55%" }),
  },
  {
    titulo: "Menestras y granos",
    texto: "Lentejas, frejoles, garbanzos y más para tu despensa.",
    medio: PREVIA("06-menestras-granos", "Montones de menestras: lentejas anaranjadas, frejoles blancos, negros y rojos, lentejas verdes y garbanzos", { movil: "50% 55%", escritorio: "50% 50%" }),
  },
];

/**
 * Las imágenes de vista previa NUNCA se usan en producción (sus permisos no están confirmados): solo en desarrollo, y allí se
 * pueden apagar con `NEXT_PUBLIC_VISTA_PREVIA_FOTOS=0` para ver el conjunto verificado. En producción se ignora la variable.
 */
export function elegirMensajes(entorno: { NODE_ENV?: string; NEXT_PUBLIC_VISTA_PREVIA_FOTOS?: string }): MensajeBanner[] {
  const previa = entorno.NODE_ENV !== "production" && entorno.NEXT_PUBLIC_VISTA_PREVIA_FOTOS !== "0";
  return previa ? MENSAJES_VISTA_PREVIA : MENSAJES_VERIFICADOS;
}
