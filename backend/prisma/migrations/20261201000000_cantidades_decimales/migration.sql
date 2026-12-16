-- Cantidades decimales exactas (kg, L): INTEGER → NUMERIC(12,3).
--
-- ADITIVA y SIN PÉRDIDA: todo entero cabe en NUMERIC(12,3) (p. ej. 40 → 40.000); no se borra ni se recalcula ningún dato,
-- no se toca ningún pedido ni importe. Las filas existentes conservan exactamente sus valores. Se revierte con
-- ALTER COLUMN … TYPE INTEGER solo mientras no exista ninguna cantidad fraccionaria.
--
-- Qué cambia en las restricciones:
--   · carrito_items / lineas_pedido: la cantidad ya no es «entera de 1 a 10000», sino «mayor que 0 y como máximo 10000».
--   · lineas_pedido.subtotal = round(precio_unitario × cantidad, 2). Con cantidades enteras el producto ya tiene 2 decimales,
--     de modo que los pedidos existentes siguen cumpliendo la restricción sin cambios.
--   · La invariante del stock (0 ≤ reservado ≤ físico) y los CHECK de reservas y movimientos no cambian de significado.
-- La divisibilidad por unidad (los productos por unidad/docena/manojo/paquete/gramo siguen siendo enteros) la impone el dominio.
BEGIN;

ALTER TABLE "carrito_items" DROP CONSTRAINT "carrito_items_cantidad_chk";
ALTER TABLE "lineas_pedido" DROP CONSTRAINT "lineas_pedido_cantidad_chk";
ALTER TABLE "lineas_pedido" DROP CONSTRAINT "lineas_pedido_subtotal_chk";

ALTER TABLE "inventarios"
  ALTER COLUMN "stock_fisico" TYPE NUMERIC(12,3) USING "stock_fisico"::numeric(12,3),
  ALTER COLUMN "stock_reservado" TYPE NUMERIC(12,3) USING "stock_reservado"::numeric(12,3);

ALTER TABLE "movimientos_inventario"
  ALTER COLUMN "variacion_fisica" TYPE NUMERIC(12,3) USING "variacion_fisica"::numeric(12,3),
  ALTER COLUMN "variacion_reservada" TYPE NUMERIC(12,3) USING "variacion_reservada"::numeric(12,3),
  ALTER COLUMN "stock_fisico_despues" TYPE NUMERIC(12,3) USING "stock_fisico_despues"::numeric(12,3),
  ALTER COLUMN "stock_reservado_despues" TYPE NUMERIC(12,3) USING "stock_reservado_despues"::numeric(12,3);

ALTER TABLE "reservas_inventario"
  ALTER COLUMN "cantidad" TYPE NUMERIC(12,3) USING "cantidad"::numeric(12,3);

ALTER TABLE "carrito_items"
  ALTER COLUMN "cantidad" TYPE NUMERIC(12,3) USING "cantidad"::numeric(12,3);

ALTER TABLE "lineas_pedido"
  ALTER COLUMN "cantidad" TYPE NUMERIC(12,3) USING "cantidad"::numeric(12,3);

ALTER TABLE "carrito_items" ADD CONSTRAINT "carrito_items_cantidad_chk" CHECK ("cantidad" > 0 AND "cantidad" <= 10000);
ALTER TABLE "lineas_pedido" ADD CONSTRAINT "lineas_pedido_cantidad_chk" CHECK ("cantidad" > 0 AND "cantidad" <= 10000);
ALTER TABLE "lineas_pedido" ADD CONSTRAINT "lineas_pedido_subtotal_chk" CHECK ("subtotal" = round("precio_unitario" * "cantidad", 2));

COMMIT;
