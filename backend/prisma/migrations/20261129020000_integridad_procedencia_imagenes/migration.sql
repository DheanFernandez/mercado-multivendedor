BEGIN;

-- PostgreSQL admite UNKNOWN en un CHECK. Exigir la huella y los bytes explícitamente.
ALTER TABLE "producto_imagenes" DROP CONSTRAINT "producto_imagenes_procedencia_chk",
ADD CONSTRAINT "producto_imagenes_procedencia_chk" CHECK (
  "procedencia" IS NULL
  OR (
    "declaradaPorId" IS NOT NULL
    AND "sha256" IS NOT NULL AND "sha256" ~ '^[0-9a-f]{64}$'
    AND "bytes" IS NOT NULL AND "bytes" BETWEEN 1 AND 2097152
    AND ("procedencia" <> 'AUTORIZADA' OR length(btrim(coalesce("detalleProcedencia", ''))) >= 3)
  )
);

COMMIT;
