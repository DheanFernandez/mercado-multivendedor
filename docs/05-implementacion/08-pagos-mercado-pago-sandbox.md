# 08 · Pagos en línea con Mercado Pago (solo entorno de PRUEBA)

Implementa ADR-005 (pago único con Mercado Pago Checkout Pro) **solo con credenciales de prueba**. El pago al recoger
sigue siendo el método por defecto y funciona igual que antes. Producción está bloqueada en el código.

## Limitaciones verificadas de Mercado Pago Perú (documentación oficial para desarrolladores, consultada el 2026-12-02)

| Tema | Lo que dice la documentación | Consecuencia aquí |
|---|---|---|
| Checkout Pro | Preferencias (`POST /checkout/preferences`) con `items` en `PEN`, `external_reference`, `back_urls`, `notification_url`, vencimiento (`expires`, `expiration_date_to`), `binary_mode`. | Implementado. |
| Credenciales | Credenciales de prueba de la aplicación y cuentas de prueba (vendedor/comprador); tarjetas de prueba con titular `APRO`, `OTHE`, `CONT`. | Solo se aceptan credenciales de prueba (`MERCADOPAGO_ENTORNO=prueba`). |
| Webhooks | Firma `x-signature` (`ts`, `v1`) = HMAC-SHA256 de `id:[data.id];request-id:[x-request-id];ts:[ts];`; responder 200/201 en 22 s; reintentos. | Firma verificada, deduplicación por `x-request-id`, el estado se consulta a la API. |
| Reembolsos | `POST /v1/payments/{id}/refunds` (total o parcial con `amount`), `X-Idempotency-Key` obligatoria. | Reembolsos totales y parciales con clave idempotente. |
| Split 1:1 | Disponible en Perú: cada vendedor vincula su cuenta por OAuth (KYC) y la plataforma cobra comisión (`marketplace_fee`). Un pago va a UN vendedor. | **No implementado**: requiere OAuth de cada comerciante. |
| Split 1:N | «Disponible únicamente para vendedores de cartera asesorada», previa gestión con el equipo comercial. | **Bloqueado**: no hay forma autorizada de repartir un pago entre varios puestos. |

No verificado en la documentación (se debe confirmar con la cuenta real de pruebas): qué enlace usar con credenciales de
prueba (`sandbox_init_point` o `init_point`; configurable con `MERCADOPAGO_URL_CHECKOUT`), la tolerancia de tiempo de
la firma (aquí 10 min) y la lista completa de estados de `/v1/payments`.

## Qué funciona, qué es simulado y qué requiere aprobación

- **Funciona en sandbox (con credenciales de prueba configuradas)**: crear la preferencia con el total exacto, ir al
  checkout, webhook firmado, verificación al volver, conciliación periódica, aprobación de todos los puestos del pedido,
  compensación y reembolsos (totales y parciales) contra la API de pruebas.
- **Simulado**: el dinero. Todo cobro es de prueba y la interfaz lo dice siempre («Modo de prueba · sin dinero real»).
  En las pruebas automatizadas Mercado Pago se sustituye por dobles y por un servidor HTTP local: **no se hizo ninguna
  llamada real** a Mercado Pago (no había credenciales de prueba configuradas).
- **Requiere aprobación de Mercado Pago**: repartir un pago entre varios comerciantes (Split 1:N, cartera asesorada) o
  vincular cada comerciante por OAuth (Split 1:1, un vendedor por pago). Mientras tanto, en pruebas el cobro va a la
  cuenta de prueba de la aplicación: **no se promete ni se automatiza ninguna distribución posterior**.

## Diseño

- Módulo `payments` (hexagonal): `PasarelaPagoPort` → `MercadoPagoAdapter` (fetch, token solo en `Authorization`,
  nunca en errores ni registros), `PagoRepository` → Prisma. Pedidos expone `PedidosParaPagos` (`orders/index.ts`);
  Pagos nunca escribe tablas de Pedidos.
- Importes: céntimos enteros; conversión con la API **por texto** (`24.5` ⇄ `2450`); `NUMERIC(16,2)` en la base.
- Tablas nuevas (migración `20261203000000_pagos_en_linea`, solo aditiva): `pagos`, `eventos_pago` (auditoría solo
  inserción, trigger), `notificaciones_pago` (única por `x-request-id`), `reembolsos_pago` (clave única = idempotencia).
  Índice único parcial: **un solo intento activo por pedido**.
- Estados del pago: PENDIENTE, EN_PROCESO, APROBADO, RECHAZADO, EXPIRADO, CANCELADO, REEMBOLSADO.

## Reglas de seguridad del cobro

1. Volver del checkout **no** cambia nada: el frontend pide al backend que consulte a Mercado Pago.
2. El webhook sin firma válida responde 401 sin consultar nada; con firma válida, el estado se **consulta a la API**.
3. Importe o moneda distintos del total del pedido ⇒ no se aprueba y se devuelve el cobro.
4. Aprobado ⇒ en UNA transacción el pago pasa a APROBADO y todos los subpedidos a PAGO_APROBADO (historial `PAGO`).
5. El enlace vence 30 min después o 5 min antes que la reserva (lo que ocurra antes); con `binary_mode` no hay pagos
   «pendientes» que se acrediten después.
6. Aprobación que ya no se puede aplicar (reserva vencida, pedido cancelado o ya gestionado por un puesto, otro intento
   activo) ⇒ **compensación**: reembolso total; si la reserva venció, además se anula lo que seguía esperando. Nunca se
   entrega un pedido cuya reserva se liberó.
7. Segundo cobro aprobado para el mismo intento ⇒ duplicado, se devuelve. Un reembolso total por cobro (`TOTAL:<id>`).
8. Un puesto que cancela su parte de un pedido pagado ⇒ la conciliación devuelve **ese subtotal** (`SUBPEDIDO:<id>`).
9. Con un pago en curso, un puesto no puede pasar el pedido a preparación como si fuera a cobrarse al recoger (409).
10. En `NODE_ENV=production`, `MERCADOPAGO_ENTORNO=produccion` aborta el arranque y `prueba` exige
    `MERCADOPAGO_PRUEBA_EN_PRODUCCION=si`.

## Rutas

| Ruta | Acceso |
|---|---|
| `GET /api/v1/pagos/disponibilidad` | Pública (sin credenciales en la respuesta) |
| `POST/GET /api/v1/pedidos/:id/pago-en-linea`, `POST …/verificacion` | Cliente dueño |
| `POST /api/v1/pagos/webhooks/mercado-pago` | Pública con firma HMAC obligatoria |
| `GET /api/v1/admin/pagos`, `POST /api/v1/admin/pagos/conciliacion` | Administrador |

## Cómo probar en sandbox (cuando se tengan credenciales de prueba)

1. Aplicar la migración en la base que use la API (nunca en producción sin decisión expresa).
2. En `backend/.env` (no versionado): `MERCADOPAGO_ENTORNO=prueba`, `MERCADOPAGO_ACCESS_TOKEN` (de prueba) y
   `MERCADOPAGO_WEBHOOK_SECRET`. Para webhooks en local hace falta una URL https pública (túnel) en
   `MERCADOPAGO_NOTIFICACION_URL`; sin ella el estado llega por la verificación al volver y por la conciliación.
3. Pagar con una cuenta compradora de prueba y una tarjeta de prueba (titular `APRO` aprueba, `OTHE` rechaza).

## Pruebas

- Unitarias (`payments/**/*.spec.ts`, 41): importes, firma, estados, configuración, casos de uso (concurrencia,
  duplicados, importes, compensación, reembolsos, webhook falso) y adaptador HTTP contra un servidor local.
- Pedidos: guarda «pago en curso» y fachada `PedidosParaPagos`.
- HTTP (`test/pagos.e2e-spec.ts`) y PostgreSQL real en esquema desechable (`test/pagos.db-spec.ts`).
- Frontend: `lib/pagos.test.ts`, `components/pedidos/PagoEnLinea.test.tsx`, acciones del puesto.
