-- CreateTable
CREATE TABLE "puesto_trabajadores" (
    "puesto_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "asignado_por_id" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "puesto_trabajadores_pkey" PRIMARY KEY ("puesto_id","usuario_id")
);

-- CreateIndex
CREATE INDEX "puesto_trabajadores_usuario_id_idx" ON "puesto_trabajadores"("usuario_id");

-- AddForeignKey
ALTER TABLE "puesto_trabajadores" ADD CONSTRAINT "puesto_trabajadores_puesto_id_fkey" FOREIGN KEY ("puesto_id") REFERENCES "puestos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "puesto_trabajadores" ADD CONSTRAINT "puesto_trabajadores_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS sin políticas (Supabase expone public por PostgREST); el backend usa el rol postgres.
ALTER TABLE "puesto_trabajadores" ENABLE ROW LEVEL SECURITY;
