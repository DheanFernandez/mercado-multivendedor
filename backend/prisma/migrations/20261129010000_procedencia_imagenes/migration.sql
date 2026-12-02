-- CreateEnum
CREATE TYPE "ProcedenciaImagen" AS ENUM ('PROPIA', 'AUTORIZADA');

-- AlterTable: columnas anulables (las imágenes existentes conservan procedencia desconocida; no se inventa)
ALTER TABLE "producto_imagenes" ADD COLUMN "procedencia" "ProcedenciaImagen",
ADD COLUMN "detalleProcedencia" TEXT,
ADD COLUMN "declaradaPorId" UUID,
ADD COLUMN "sha256" CHAR(64),
ADD COLUMN "bytes" INTEGER;

-- Restricciones que Prisma no expresa: una procedencia declarada exige quién la declaró, la huella y el tamaño;
-- AUTORIZADA exige el detalle de la autorización.
ALTER TABLE "producto_imagenes" ADD CONSTRAINT "producto_imagenes_procedencia_chk" CHECK (
  "procedencia" IS NULL
  OR ("declaradaPorId" IS NOT NULL AND "sha256" ~ '^[0-9a-f]{64}$' AND "bytes" BETWEEN 1 AND 2097152
      AND ("procedencia" <> 'AUTORIZADA' OR length(btrim(coalesce("detalleProcedencia", ''))) >= 3))
);
