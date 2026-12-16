# Promociones del comerciante (2026-12-02)

Tres clases de promoción, una por producto, que el comerciante pone en pocos clics y que el cliente ve y paga tal cual:

| Tipo | Qué hace | Lo que ve el cliente |
|---|---|---|
| `PRECIO_OFERTA` | Rebaja el precio (siempre **menor** que el actual) | Precio normal gris y tachado con su unidad; debajo el de oferta en verde y «−19 %» |
| `REGALO` | Al llevar `compraMinima` (por cada múltiplo completo) se entrega `cantidadRegalo` de otro producto **del mismo puesto**, o del mismo producto («lleva 2, el tercero gratis») | «Lleva 2 kg y llévate 1 kg de Mango Kent gratis»; en el carrito, una línea «Regalo · Gratis» |
| `DESCUENTO_OTRO` | Al llevar `compraMinima`, otro producto del puesto tiene 1–90 % de descuento | «Lleva 3 kg y Mango Kent tiene 20 % de descuento»; el otro producto sale con su precio rebajado |

Fecha de fin opcional. Quitar la promoción devuelve el precio normal.

## Cómo se usa (comerciante)
- **Precio de oferta:** Mis productos → «Poner en oferta» → escribir el precio → «Poner oferta» (tres pasos).
- **Regalo o descuento:** página del producto → sección «Oferta» → elegir el tipo → completar dos datos. La pantalla muestra «Así lo verá el cliente» antes de guardar.
- Solo el comerciante titular escribe (el personal y el administrador no; el administrador consulta).

## Diseño
- **Tabla `promociones`** (una por producto; claves compuestas con el puesto: el producto beneficiado es del mismo puesto). Cada tipo exige sus datos y solo los suyos (CHECK con `IS NOT NULL`: un CHECK que da NULL se acepta en PostgreSQL).
- **Una sola función pura** (`aplicarPromociones`) calcula precios y regalos. La usan el carrito que se muestra y el pedido que se crea, así el cliente paga exactamente lo que vio. Importes en céntimos enteros; cantidades en milésimas exactas.
- **Pedido:** `lineas_pedido` guarda el precio efectivo, el **precio de lista** (instantánea), el texto de la promoción y `es_regalo`. Un regalo cuesta 0; un producto puede estar comprado y regalado a la vez (único por subpedido+producto+regalo). Los pedidos existentes no cambian.
- **Inventario:** los regalos se **reservan** con el pedido (una entrada por producto: comprado + regalado), se liberan al cancelar y se descuentan al entregar.
- **Regalo sin existencias:** se entrega menos, no falla el pedido. El pedido lee la disponibilidad del regalo por su propia transacción.
- **Catálogo público:** cada producto trae `oferta` y `GET /catalogo/productos?enOferta=true` lista solo los que tienen promoción. Una oferta que ya no rebaja el precio (porque el comerciante bajó el precio normal) no se muestra.

## API
`GET /api/v1/promociones`, `GET|PUT|DELETE /api/v1/productos/:id/promocion` (GET sin promoción: 404). OpenAPI regenerado.

## Límites y decisiones pendientes
- Una promoción por producto; no se combinan varias del mismo producto.
- Si el producto es el regalo de otro y se agota, el regalo se reduce o desaparece sin avisar al comerciante.
- El orden «precio más bajo/más alto» y los filtros de precio del catálogo usan el precio normal, no el de oferta.
- Un cupón por código, promociones por puesto completo o por monto del pedido no están: se piden aparte.
- La migración `20261202000000_promociones` es aditiva (tabla nueva y tres columnas opcionales). Solo se aplicó a la base local de desarrollo y a la de pruebas; producción requiere autorización.
