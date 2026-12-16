-- Procedencia ILUSTRATIVA: una imagen generada con IA o ilustrativa ya no puede declararse como fotografía propia o autorizada.
-- Es un valor nuevo del enumerado (aditivo): las filas existentes no cambian. El CHECK de integridad vigente
-- (huella, tamaño y quién la declaró para cualquier procedencia no nula) ya cubre el valor nuevo; el detalle es opcional.
-- (Se mantiene en su propia migración porque un valor nuevo de un enumerado no puede usarse en la transacción que lo crea.)
ALTER TYPE "ProcedenciaImagen" ADD VALUE IF NOT EXISTS 'ILUSTRATIVA';
