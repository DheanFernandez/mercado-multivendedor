/**
 * Optimización de fotografías de producto ANTES de subirlas (spec 004, E6; carga segura en el backend: tipo por firma real
 * y ≤ 2 MB). Redimensiona al lado mayor `MAX_LADO`, respeta la orientación EXIF, conserva la transparencia y codifica en
 * WebP. Al redibujar en un lienzo se descartan los metadatos (EXIF, GPS).
 *
 * `prepararImagen` es lo que usa la interfaz: acepta CUALQUIER imagen que el navegador pueda leer (JPEG, PNG, WebP, GIF, BMP,
 * AVIF…), la convierte a WebP y, si aun así pesa más de 2 MB, la reduce sola (menos resolución y calidad) en vez de rechazarla.
 */
export const MAX_LADO = 1600;
export const CALIDAD_WEBP = 0.85;
/** Tamaño máximo aceptado del archivo ELEGIDO (se optimiza antes de enviarlo). */
export const MAX_ENTRADA = 15 * 1024 * 1024;
/** Límite del servidor para el archivo ENVIADO. */
export const MAX_SUBIDA = 2 * 1024 * 1024;

/** Formatos que el servidor reconoce por su firma. Cualquier otro se convierte a WebP en el navegador. */
export const TIPOS_DEL_SERVIDOR = ["image/jpeg", "image/png", "image/webp"];

export const dimensionesDestino = (ancho: number, alto: number, max = MAX_LADO) => {
  const escala = Math.min(1, max / Math.max(ancho, alto));
  return { ancho: Math.max(1, Math.round(ancho * escala)), alto: Math.max(1, Math.round(alto * escala)) };
};

/** Redibuja la imagen en WebP al lado y calidad indicados. null si el navegador no puede leerla o codificarla. */
async function aWebp(archivo: File, lado: number, calidad: number): Promise<File | null> {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return null;
  try {
    const mapa = await createImageBitmap(archivo, { imageOrientation: "from-image" });
    const { ancho, alto } = dimensionesDestino(mapa.width, mapa.height, lado);
    const lienzo = document.createElement("canvas");
    lienzo.width = ancho;
    lienzo.height = alto;
    const ctx = lienzo.getContext("2d");
    if (!ctx) return null;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(mapa, 0, 0, ancho, alto);
    mapa.close();
    const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, "image/webp", calidad));
    if (!blob || blob.type !== "image/webp") return null;
    const nombre = archivo.name.replace(/\.[^.]+$/, "") || "foto";
    return new File([blob], `${nombre}.webp`, { type: "image/webp" });
  } catch {
    return null;
  }
}

export async function optimizarImagen(archivo: File): Promise<File> {
  const webp = await aWebp(archivo, MAX_LADO, CALIDAD_WEBP);
  // Si el navegador no puede optimizar, o el resultado pesa más que el original, se usa el original: el servidor valida igual.
  return !webp || webp.size >= archivo.size ? archivo : webp;
}

/** Pasos de reducción: cada uno baja la resolución y la calidad hasta que la imagen cabe en `MAX_SUBIDA`. */
const REDUCCIONES: [lado: number, calidad: number][] = [
  [MAX_LADO, CALIDAD_WEBP],
  [MAX_LADO, 0.7],
  [1200, 0.7],
  [900, 0.65],
  [600, 0.6],
];

/**
 * Deja la imagen lista para subir. Lanza un Error con un mensaje para la persona solo si no es una imagen, el navegador no
 * puede leerla o no hay forma de reducirla a 2 MB.
 */
export async function prepararImagen(archivo: File): Promise<File> {
  if (!archivo.type.startsWith("image/")) throw new Error("Elija un archivo de imagen.");
  const sirveTalCual = TIPOS_DEL_SERVIDOR.includes(archivo.type) && archivo.size <= MAX_SUBIDA;
  let legible = false;
  for (const [lado, calidad] of REDUCCIONES) {
    const webp = await aWebp(archivo, lado, calidad);
    if (!webp) break;
    legible = true;
    if (webp.size <= MAX_SUBIDA) return sirveTalCual && archivo.size <= webp.size ? archivo : webp;
  }
  if (sirveTalCual) return archivo;
  throw new Error(legible ? "No se pudo reducir la imagen a un tamaño admitido. Pruebe con otra." : "Este navegador no puede leer ese archivo como imagen. Pruebe con una foto JPG, PNG o WebP.");
}
