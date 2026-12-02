/**
 * Optimización de fotografías de producto ANTES de subirlas (spec 004, E6; carga segura en el backend: tipo por firma real
 * y ≤ 2 MB). Redimensiona al lado mayor `MAX_LADO`, respeta la orientación EXIF, conserva la transparencia y codifica en
 * WebP. Al redibujar en un lienzo se descartan los metadatos (EXIF, GPS). Si el navegador no puede optimizar, o el
 * resultado pesa más que el original, se usa el original: el servidor valida igual.
 */
export const MAX_LADO = 1600;
export const CALIDAD_WEBP = 0.85;
/** Tamaño máximo aceptado del archivo ELEGIDO (se optimiza antes de enviarlo). */
export const MAX_ENTRADA = 15 * 1024 * 1024;
/** Límite del servidor para el archivo ENVIADO. */
export const MAX_SUBIDA = 2 * 1024 * 1024;

export const dimensionesDestino = (ancho: number, alto: number, max = MAX_LADO) => {
  const escala = Math.min(1, max / Math.max(ancho, alto));
  return { ancho: Math.max(1, Math.round(ancho * escala)), alto: Math.max(1, Math.round(alto * escala)) };
};

export async function optimizarImagen(archivo: File): Promise<File> {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return archivo;
  try {
    const mapa = await createImageBitmap(archivo, { imageOrientation: "from-image" });
    const { ancho, alto } = dimensionesDestino(mapa.width, mapa.height);
    const lienzo = document.createElement("canvas");
    lienzo.width = ancho;
    lienzo.height = alto;
    const ctx = lienzo.getContext("2d");
    if (!ctx) return archivo;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(mapa, 0, 0, ancho, alto);
    mapa.close();
    const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, "image/webp", CALIDAD_WEBP));
    if (!blob || blob.type !== "image/webp" || blob.size >= archivo.size) return archivo;
    const nombre = archivo.name.replace(/\.[^.]+$/, "") || "foto";
    return new File([blob], `${nombre}.webp`, { type: "image/webp" });
  } catch {
    return archivo;
  }
}
