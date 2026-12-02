# Fechas desplazadas en `mercado_dev` (zona horaria, 30/11/2026)

**Alcance:** solo la base local `mercado_dev`. Supabase (producción) está en UTC y no se vio afectado; `mercado_test` solo
contiene esquemas desechables.

## Causa

El adaptador `@prisma/adapter-pg` 7.10.1 descarta el desfase horario de los `timestamptz`. Con la sesión de PostgreSQL en
`America/Bogota`, cada `Date` escrito **por el cliente de modelos de Prisma** (`create`/`update`) se guardó 5 h más tarde
del instante real. Las escrituras por SQL crudo (`$queryRaw` con `toISOString()::timestamptz`) y los valores por defecto
de la base (`now()`/`CURRENT_TIMESTAMP`) son correctos. El 30/11 se cambió a UTC con
`ALTER DATABASE mercado_dev SET timezone TO 'UTC'` (y `mercado_test`). Desde entonces todo se escribe bien, y la API
responde 503 en `/api/v1/salud` si la sesión no está en UTC.

## Medición (solo lectura, 30/11/2026 ~22:15 hora de Lima)

Cada fila se comparó con otra escrita en la **misma transacción** por un camino correcto (`pedidos.creado_en`, SQL crudo):

| Tabla.columna | Desplazadas | Total | Desfase |
|---|---|---|---|
| `subpedidos.creado_en` / `actualizado_en` | 37 | 49 | +5 h exactas |
| `historial_estados_subpedido.creado_en` | 77 | 103 | +5 h |
| `pedidos.creado_en`, `pedidos.reserva_vence_en` | 0 | 28 | — (SQL crudo) |
| `reservas_inventario.*`, `movimientos_inventario.creado_en`, `inventarios.*` | 0 | — | — (SQL crudo o `now()`) |

- Afectados: pedidos creados **antes de 2026-12-01 02:52 UTC**; el último afectado es de las 02:40 UTC y el primero
  correcto, de las 02:52 UTC.
- Posibles, sin forma de medirlos con certeza: columnas `actualizadoEn` (`@updatedAt`) de `usuarios`, `productos`,
  `categorias`, `comerciantes` y `puestos` modificadas por Prisma entre el 29/11 y el cambio. Ninguna regla de negocio
  las usa.
- **La expiración no se vio afectada:** usa `pedidos.reserva_vence_en` y `reservas_inventario.expira_en`, que son correctas.
- Efecto visible: horas del historial y de la cola «Por atender» 5 h por delante en esos 37 subpedidos (pueden aparecer
  en otro orden que el real).

Consultas reproducibles (solo lectura): `fechas-desplazadas.mjs` y `fechas-diferencias.mjs` del scratchpad de la sesión.

## Plan de corrección (NO aplicado; requiere aprobación)

Los triggers de inmutabilidad (`subpedidos_solo_estado`) y el historial de solo inserción **impiden** corregir estas
filas sin desactivar protecciones de auditoría. Opciones:

1. **Dejarlas (recomendado):** son datos de desarrollo; producción nunca tuvo el problema. Documentado aquí.
2. Corregirlas en una transacción con respaldo previo (`pg_dump`): desactivar los triggers de esas dos tablas solo
   dentro de la transacción, restar 5 h a las filas identificadas por la comparación con `pedidos.creado_en`
   (diferencia entre 4 h 59 min y 5 h 1 min) y reactivar los triggers. Exige autorización expresa, porque toca registros de auditoría.
3. Volver a crear la demostración desde cero con `db:dev:limpiar` + `db:dev:seed` (borra pedidos de prueba: no
   autorizado).
