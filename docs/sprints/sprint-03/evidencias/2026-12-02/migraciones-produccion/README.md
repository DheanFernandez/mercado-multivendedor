# Migraciones de producción · 2026-12-02

- **Autorizó:** Dhean (dueño del proyecto Supabase), 2026-12-02, solo para aplicar las 8 migraciones pendientes.
- **Resultado: CORRECTO.** Se aplicaron exactamente las 8 pendientes (`20261109000000_pedidos` a `20261203000000_pagos_en_linea`). `migrate status` final: «Database schema is up to date!».
- Servidor PostgreSQL 17.12; zona horaria `UTC`; bucket `productos` existe (público, sin límite de tamaño ni tipos MIME: pendiente de ajustar).
- Orden seguido: respaldo → verificación del respaldo y conteos → `migrate status` (8 pendientes) → `migrate deploy` → `migrate status` → conteos. Sin `migrate reset`, `db push` ni SQL manual. Conexión con `sslmode=verify-full`.
- Todas las tablas de dominio tenían 0 filas antes y después; `_prisma_migrations` pasó de 4 a 12.

Archivos: `respaldo.txt`, `migrate-status-antes.txt`, `migrate-deploy.txt`, `migrate-status-despues.txt`, `conteos.txt`. Ninguno contiene secretos ni URLs.

## Cómo restaurar el respaldo (solo con autorización; reemplaza el esquema `public`)

El respaldo contiene el esquema `public` anterior (4 migraciones). Restaurar en una base **desechable** para comprobarlo:

```bash
docker run --rm -v "D:/2026_II/respaldos-mercado:/out:ro" postgres:17 pg_restore --list /out/supabase-public-2026-12-02-antes-migrar.dump
# Restauración (ejemplo en una base vacía):  pg_restore --no-owner --no-privileges -d "<URL destino>" archivo.dump
```

Para volver atrás en producción: con autorización expresa, eliminar los objetos creados por las 8 migraciones (o recrear `public`) y restaurar con `pg_restore --clean --if-exists --no-owner --no-privileges --schema=public`; después ejecutar `migrate status`. Las tablas estaban vacías, así que no hay datos de negocio que perder.
