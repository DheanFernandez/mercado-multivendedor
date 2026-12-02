-- Pagos en línea (ADR-005): Mercado Pago Checkout Pro, primero SOLO en entorno de prueba. Solo crea tablas nuevas:
-- no modifica pedidos, subpedidos, inventario ni cuentas existentes.
BEGIN;

CREATE TYPE "EstadoPago" AS ENUM ('PENDIENTE', 'EN_PROCESO', 'APROBADO', 'RECHAZADO', 'EXPIRADO', 'CANCELADO', 'REEMBOLSADO');
CREATE TYPE "EntornoPago" AS ENUM ('PRUEBA', 'PRODUCCION');
CREATE TYPE "EstadoReembolso" AS ENUM ('SOLICITADO', 'APROBADO', 'FALLIDO');

CREATE TABLE "pagos" (
    "id" UUID NOT NULL,
    "pedido_id" UUID NOT NULL,
    "proveedor" TEXT NOT NULL,
    "entorno" "EntornoPago" NOT NULL,
    "estado" "EstadoPago" NOT NULL DEFAULT 'PENDIENTE',
    "monto" DECIMAL(16,2) NOT NULL,
    "moneda" CHAR(3) NOT NULL,
    "preferencia_id" TEXT,
    "url_checkout" TEXT,
    "pago_proveedor_id" TEXT,
    "estado_proveedor" TEXT,
    "detalle_proveedor" TEXT,
    "monto_reembolsado" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "vence_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "pagos_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "eventos_pago" (
    "id" UUID NOT NULL,
    "pago_id" UUID NOT NULL,
    "tipo" TEXT NOT NULL,
    "estado_anterior" "EstadoPago",
    "estado_nuevo" "EstadoPago",
    "detalle" JSONB,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "eventos_pago_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "notificaciones_pago" (
    "id" UUID NOT NULL,
    "proveedor" TEXT NOT NULL,
    "id_solicitud" TEXT NOT NULL,
    "tipo" TEXT,
    "accion" TEXT,
    "recurso_id" TEXT,
    "firma_valida" BOOLEAN NOT NULL,
    "resultado" TEXT NOT NULL,
    "detalle" TEXT,
    "recibida_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "procesada_en" TIMESTAMPTZ(3),
    CONSTRAINT "notificaciones_pago_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "reembolsos_pago" (
    "id" UUID NOT NULL,
    "pago_id" UUID NOT NULL,
    "subpedido_id" UUID,
    "pago_proveedor_id" TEXT NOT NULL,
    "monto" DECIMAL(16,2) NOT NULL,
    "motivo" TEXT NOT NULL,
    "clave" TEXT NOT NULL,
    "estado" "EstadoReembolso" NOT NULL DEFAULT 'SOLICITADO',
    "reembolso_proveedor_id" TEXT,
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "reembolsos_pago_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "pagos_preferencia_id_key" ON "pagos"("preferencia_id");
CREATE UNIQUE INDEX "pagos_pago_proveedor_id_key" ON "pagos"("pago_proveedor_id");
CREATE INDEX "pagos_pedido_id_idx" ON "pagos"("pedido_id");
CREATE INDEX "pagos_estado_actualizado_en_idx" ON "pagos"("estado", "actualizado_en");
CREATE INDEX "eventos_pago_pago_id_creado_en_idx" ON "eventos_pago"("pago_id", "creado_en");
CREATE UNIQUE INDEX "notificaciones_pago_proveedor_id_solicitud_key" ON "notificaciones_pago"("proveedor", "id_solicitud");
CREATE INDEX "notificaciones_pago_recibida_en_idx" ON "notificaciones_pago"("recibida_en");
CREATE UNIQUE INDEX "reembolsos_pago_clave_key" ON "reembolsos_pago"("clave");
CREATE INDEX "reembolsos_pago_estado_creado_en_idx" ON "reembolsos_pago"("estado", "creado_en");

ALTER TABLE "pagos" ADD CONSTRAINT "pagos_pedido_id_fkey" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "eventos_pago" ADD CONSTRAINT "eventos_pago_pago_id_fkey" FOREIGN KEY ("pago_id") REFERENCES "pagos"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "reembolsos_pago" ADD CONSTRAINT "reembolsos_pago_pago_id_fkey" FOREIGN KEY ("pago_id") REFERENCES "pagos"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "reembolsos_pago" ADD CONSTRAINT "reembolsos_pago_subpedido_id_fkey" FOREIGN KEY ("subpedido_id") REFERENCES "subpedidos"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- A lo sumo UN pago activo por pedido: dos solicitudes simultáneas no pueden crear dos cobros (red de seguridad del caso de uso).
CREATE UNIQUE INDEX "pagos_un_activo_por_pedido" ON "pagos"("pedido_id") WHERE "estado" IN ('PENDIENTE', 'EN_PROCESO', 'APROBADO');

-- Importes exactos y coherentes (céntimos con NUMERIC; nunca coma flotante).
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_monto_chk" CHECK ("monto" > 0);
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_reembolsado_chk" CHECK ("monto_reembolsado" >= 0 AND "monto_reembolsado" <= "monto");
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_moneda_chk" CHECK ("moneda" = 'PEN');
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_proveedor_chk" CHECK ("proveedor" = 'MERCADO_PAGO');
ALTER TABLE "reembolsos_pago" ADD CONSTRAINT "reembolsos_pago_monto_chk" CHECK ("monto" > 0);
ALTER TABLE "reembolsos_pago" ADD CONSTRAINT "reembolsos_pago_intentos_chk" CHECK ("intentos" >= 0);
ALTER TABLE "eventos_pago" ADD CONSTRAINT "eventos_pago_tipo_chk" CHECK (length("tipo") BETWEEN 1 AND 50);

-- Auditoría de solo inserción (misma función que el historial de pedidos).
CREATE TRIGGER "eventos_pago_inmutable_trg" BEFORE UPDATE OR DELETE ON "eventos_pago" FOR EACH ROW EXECUTE FUNCTION "pedidos_registro_solo_insercion"();

-- Igual que el resto de tablas: sin acceso desde la API de datos de Supabase (la API NestJS usa el rol propietario).
ALTER TABLE "pagos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "eventos_pago" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notificaciones_pago" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reembolsos_pago" ENABLE ROW LEVEL SECURITY;

COMMIT;
