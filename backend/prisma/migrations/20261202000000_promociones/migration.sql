-- Promociones del comerciante: precio de oferta, regalo por compra y descuento en otro producto.
-- Aditiva: tabla nueva y tres columnas opcionales en lineas_pedido. No cambia ningún dato existente.
BEGIN;

CREATE TYPE "TipoPromocion" AS ENUM ('PRECIO_OFERTA', 'REGALO', 'DESCUENTO_OTRO');

CREATE TABLE "promociones" (
  "id" UUID NOT NULL,
  "producto_id" UUID NOT NULL,
  "puesto_id" UUID NOT NULL,
  "tipo" "TipoPromocion" NOT NULL,
  "precio_oferta" NUMERIC(10,2),
  "compra_minima" NUMERIC(12,3),
  "producto_beneficio_id" UUID,
  "cantidad_regalo" NUMERIC(12,3),
  "porcentaje_descuento" INTEGER,
  "activa" BOOLEAN NOT NULL DEFAULT true,
  "vigente_hasta" TIMESTAMPTZ(3),
  "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "promociones_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "promociones_producto_id_key" ON "promociones"("producto_id");
CREATE UNIQUE INDEX "promociones_producto_id_puesto_id_key" ON "promociones"("producto_id", "puesto_id");
CREATE INDEX "promociones_puesto_id_idx" ON "promociones"("puesto_id");

-- El producto de la promoción y el del beneficio pertenecen al MISMO puesto (claves compuestas con puestoId).
ALTER TABLE "promociones" ADD CONSTRAINT "promociones_producto_id_puesto_id_fkey" FOREIGN KEY ("producto_id", "puesto_id") REFERENCES "productos"("id", "puestoId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "promociones" ADD CONSTRAINT "promociones_producto_beneficio_id_puesto_id_fkey" FOREIGN KEY ("producto_beneficio_id", "puesto_id") REFERENCES "productos"("id", "puestoId") ON DELETE CASCADE ON UPDATE CASCADE;

-- Cada tipo exige sus datos y solo los suyos.
-- (PostgreSQL acepta un CHECK cuyo resultado es NULL: por eso cada dato obligatorio se exige con IS NOT NULL.)
ALTER TABLE "promociones" ADD CONSTRAINT "promociones_tipo_chk" CHECK (
  ("tipo" = 'PRECIO_OFERTA' AND "precio_oferta" IS NOT NULL AND "precio_oferta" > 0
     AND "compra_minima" IS NULL AND "producto_beneficio_id" IS NULL AND "cantidad_regalo" IS NULL AND "porcentaje_descuento" IS NULL)
  OR ("tipo" = 'REGALO' AND "precio_oferta" IS NULL AND "compra_minima" IS NOT NULL AND "compra_minima" > 0
     AND "producto_beneficio_id" IS NOT NULL AND "cantidad_regalo" IS NOT NULL AND "cantidad_regalo" > 0 AND "porcentaje_descuento" IS NULL)
  OR ("tipo" = 'DESCUENTO_OTRO' AND "precio_oferta" IS NULL AND "compra_minima" IS NOT NULL AND "compra_minima" > 0
     AND "producto_beneficio_id" IS NOT NULL AND "producto_beneficio_id" <> "producto_id" AND "cantidad_regalo" IS NULL
     AND "porcentaje_descuento" IS NOT NULL AND "porcentaje_descuento" BETWEEN 1 AND 90)
);

ALTER TABLE "promociones" ENABLE ROW LEVEL SECURITY;

-- Líneas de pedido: instantánea de la promoción aplicada. Los pedidos existentes quedan igual (columnas opcionales / falso).
ALTER TABLE "lineas_pedido" ADD COLUMN "precio_lista" NUMERIC(10,2),
  ADD COLUMN "promocion" TEXT,
  ADD COLUMN "es_regalo" BOOLEAN NOT NULL DEFAULT false;

-- Un regalo cuesta 0; las demás líneas, más que 0. El subtotal sigue siendo round(precio × cantidad, 2).
ALTER TABLE "lineas_pedido" DROP CONSTRAINT "lineas_pedido_precio_chk";
ALTER TABLE "lineas_pedido" ADD CONSTRAINT "lineas_pedido_precio_chk" CHECK (("es_regalo" AND "precio_unitario" = 0) OR (NOT "es_regalo" AND "precio_unitario" > 0));
ALTER TABLE "lineas_pedido" ADD CONSTRAINT "lineas_pedido_lista_chk" CHECK ("precio_lista" IS NULL OR "precio_lista" > 0);

-- El mismo producto puede estar comprado y, además, regalado (p. ej. «lleva 2, el tercero es gratis»).
DROP INDEX "lineas_pedido_subpedido_id_producto_id_key";
CREATE UNIQUE INDEX "lineas_pedido_subpedido_id_producto_id_es_regalo_key" ON "lineas_pedido"("subpedido_id", "producto_id", "es_regalo");

COMMIT;
