# Cantidades decimales exactas e inventario por unidad (2026-12-01)

Análisis de impacto previo a la implementación, decisiones tomadas y límites. No modifica los requisitos (`docs/01`), los ADR ni
los diagramas C4: las cantidades de mercadería ya eran el «stock» de ADR-003; aquí solo cambia su representación numérica.

## 1. Situación encontrada

| Elemento | Antes |
|---|---|
| `inventarios.stock_fisico`, `stock_reservado` | `INTEGER` |
| `movimientos_inventario` (4 columnas de cantidad) | `INTEGER` |
| `reservas_inventario.cantidad` | `INTEGER` |
| `carrito_items.cantidad` | `INTEGER`, CHECK `BETWEEN 1 AND 10000` |
| `lineas_pedido.cantidad` | `INTEGER`, CHECK `BETWEEN 1 AND 10000` y `subtotal = precio_unitario * cantidad` |
| Dominio (`Stock`, `cantidadDeItem`, `LineaPedido`, huella del carrito) | `Number.isInteger` en todos los puntos |
| API | cantidades enteras; OpenAPI `type: integer` |
| Precios | `NUMERIC(10,2)`; importes siempre en céntimos enteros (no cambia) |
| Unidades de venta | enum `UnidadVenta`: UNIDAD, KILOGRAMO, GRAMO, LITRO, DOCENA, MANOJO, PAQUETE (no cambia) |

Consecuencia: **no se podía registrar 10.5 kg ni vender 0.25 kg**; un producto por kilogramo solo admitía kilos enteros.

## 2. Alternativas evaluadas

1. **Enteros en una unidad menor (gramos, milésimas).** No exige migrar tipos, pero obliga a convertir en cada borde, mezcla
   productos con unidades distintas y rompe el contrato (40 kg pasaría a ser 40000). Descartada.
2. **`NUMERIC(12,3)` + aritmética en milésimas enteras en el dominio.** Un solo cambio de tipo, sin pérdida; el contrato JSON sigue
   siendo un número (10.5); la coma flotante no interviene. **Elegida.**
3. **`Decimal` de JavaScript en todo el dominio.** Más invasiva sin ventaja: la regla de negocio tiene a lo sumo 3 decimales.

## 3. Impacto por área y qué se hizo

| Área | Impacto | Resolución |
|---|---|---|
| Prisma / PostgreSQL | 7 columnas `INTEGER` → `NUMERIC(12,3)`; 3 CHECK | Migración **aditiva y sin pérdida** `20261201000000_cantidades_decimales` (todo entero cabe: 40 → 40.000). No toca pedidos ni importes. |
| Invariante `0 ≤ reservado ≤ físico` | Igual, sobre NUMERIC | Los CHECK no cambian de significado; la comprobación sigue en la misma sentencia `UPDATE … WHERE físico − reservado ≥ x` (ADR-003). |
| Concurrencia | Las reservas siguen siendo `UPDATE` condicional atómico con bloqueo en orden estable | Sin cambios de diseño; probado con 30 reservas simultáneas de 0.5 kg sobre 10.5 kg: exactamente 21 entran. |
| Coma flotante | Riesgo en sumas (0.1 + 0.2) | `shared/domain/cantidad.ts`: milésimas enteras, rechazo de lo que no sea decimal exacto de ≤ 3 decimales; SQL con `numeric` y parámetros como texto canónico. Las lecturas se castean a `float8` (≤ 12 dígitos: exacto). |
| Carrito | `cantidad` entera, tope = disponible | Admite decimales según la unidad del producto; el tope se compara en la misma sentencia que suma. |
| Pedido / subtotal | `subtotal = precio × cantidad` con enteros | `subtotal = round(precio × cantidad, 2)`, **mitad hacia arriba**, idéntico en dominio (BigInt) y en el CHECK. Con cantidades enteras el resultado no cambia, de modo que los pedidos existentes siguen cumpliendo la restricción. |
| Reserva / cancelación / entrega | Mismas operaciones sobre cantidades | Reservar, liberar y confirmar venta operan con NUMERIC y son idempotentes como antes. |
| Huella del carrito | `producto:cantidad` | Un entero se escribe igual que antes («3»): las huellas existentes no cambian. |
| Autorización entre comerciantes | Sin cambios | Se comprobó que sigue siendo 403 entre comerciantes, para el cliente y para la escritura del administrador. |
| Contrato API | `integer` → `number` (múltiplo de 0.001) | Compatible hacia atrás: los enteros siguen siendo válidos. Las respuestas de existencias añaden `unidadVenta`; las imágenes del catálogo, `ilustrativa`. `openapi.json` regenerado. |

## 4. Reglas por unidad

- **Kilogramo y litro:** hasta 3 decimales (0.25, 0.5, 1, 1.75, 10.5, 0.125). Mayor que cero y hasta 1 000 000 por movimiento.
- **Unidad, docena, manojo, paquete y gramo:** solo enteros (el gramo ya es la unidad menor del peso).
- Carrito y línea de pedido: hasta 10 000 por producto (igual que antes).
- La categoría **sugiere** la unidad (`frontend/lib/unidades.ts`); cada producto la fija individualmente y, si ya tiene
  existencias, no se puede cambiar desde la pantalla (evitaría reinterpretar 40 kg como 40 manojos).

## 5. Lo que NO se hizo (necesita decisión o autorización)

- **Unidades nuevas.** El enum no tiene `BOTELLA`, `CAJA` ni `SACO`. «Aceite: botella» se expresa hoy como `UNIDAD` + presentación
  («botella de 1 L»). No se inventan conversiones. Añadir unidades exige una migración de enum y definir sus reglas.
- **Bloqueo de cambio de unidad en el servidor.** Hoy lo impide solo la pantalla (el módulo de productos no conoce el inventario;
  enlazarlos crearía una dependencia circular entre módulos). Una API directa podría cambiar la unidad de un producto con existencias.
- **Aplicar la migración a producción (Supabase).** Solo se aplicó a la base local de desarrollo y a la de pruebas. Va en una
  ventana de mantenimiento corta: `ALTER COLUMN … TYPE` reescribe las tablas afectadas.
- **Reversión.** `ALTER COLUMN … TYPE INTEGER` solo es posible mientras no exista ninguna cantidad fraccionaria.
- **Corrección de imágenes ya registradas.** Ver §6.

## 6. Procedencia de las imágenes

El valor `ILUSTRATIVA` (imagen ilustrativa o generada con IA) se añade al enumerado `ProcedenciaImagen` (migración
`20261201010000_procedencia_ilustrativa`). Una imagen que lleva marcas de haber sido generada con IA (IPTC `trainedAlgorithmicMedia`,
manifiestos C2PA, texto de Stable Diffusion/Midjourney/DALL·E, etc.) **no puede registrarse como PROPIA ni AUTORIZADA**: el navegador
lo comprueba sobre el archivo original (antes de optimizarlo, porque la optimización borra los metadatos) y el servidor lo repite
con lo que recibe. Las imágenes ilustrativas se rotulan «Foto ilustrativa» en el catálogo.

Límite: una imagen sin metadatos no se puede distinguir de una fotografía. La detección es una ayuda; la garantía real es que la
interfaz pregunta y que existe la opción de declararla ilustrativa.

Hallazgo en los datos locales: la imagen de «Palta fuerte» (puesto B-12) figura como `PROPIA`. No se modificó (es un registro del
usuario). Corregirla a `ILUSTRATIVA` es un `UPDATE` de una fila y necesita su autorización.
