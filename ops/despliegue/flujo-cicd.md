# Flujo de CI/CD · ramas, comprobaciones y despliegue

> Documento de referencia de `render.yaml`, `ci.yml`, `migraciones-produccion.yml`, `dependabot.yml`, `frontend/.env.example`
> y los scripts de Vercel. Detalle de proveedores y variables: [`README.md`](README.md). Migraciones:
> [`procedimiento-migraciones-produccion.md`](procedimiento-migraciones-produccion.md).

## 1. Resumen

```
feat/* · fix/*  ──PR──▶  develop  ──PR──▶  main  ──▶  Render (API) y Vercel (frontend, producción)
        CI (ci-ok) obligatorio en cada PR        CI (ci-ok) en el commit que llega a main
```

Las migraciones de la base **no** viajan con el despliegue: se aplican aparte, con respaldo y autorización (§7).

## 2. Integración continua (`.github/workflows/ci.yml`)

Trabajos: `secretos`, `atribucion` (solo en PR), `backend` (prisma validate, lint, build, arquitectura, unitarias, e2e,
cobertura), `frontend` (tipos, lint, unitarias, `next build`) y el agregado **`ci-ok`**, que exige `success` en los
obligatorios. `ci-ok` es el único check que consultan Render y las reglas de rama.

## 3. Ramas

- `main`: producción. Solo recibe pull requests desde `develop` con `ci-ok` en verde.
- `develop`: integración. Recibe pull requests de `feat/*` y `fix/*`.
- Las reglas de protección están preparadas en `ops/despliegue/github/ruleset-main.json` y `ruleset-develop.json`
  (aplicarlas requiere autorización del responsable). Dependabot apunta a `develop`.

## 4. Flujo de un cambio

1. Rama `feat/*` o `fix/*` desde `develop`; commits sin atribución a herramientas de IA (lo comprueba `atribucion`).
2. Pull request a `develop`; CI en verde (`ci-ok`) y revisión.
3. Pull request de `develop` a `main`; CI en verde en el commit resultante.
4. **Merge a `main`** (lo hace el responsable). A partir de aquí se disparan los despliegues del §5 y §6.

## 5. API en Render (`render.yaml`)

- Despliega solo la rama `main` con `autoDeployTrigger: checksPass`: Render espera a que pasen las comprobaciones de GitHub
  (`ci-ok`) del commit antes de desplegar. Un push a otra rama no llega a producción.
- Sin `preDeployCommand`: **ninguna migración corre sola**.
- Plan `free`: el servicio se suspende a los 15 min sin tráfico. El flujo `keepalive.yml` hace `GET /api/v1/salud` cada
  10 min contra la variable de repositorio `API_URL` (si no existe, termina con un aviso). Si aun así duerme, la
  expiración de pedidos se retrasa y se pone al día a los 5 s de despertar.
- Verificación: `GET /api/v1/salud` → 200 `{"estado":"ok","baseDatos":"ok"}`.

## 6. Frontend en Vercel (`frontend/vercel.json`)

- Root Directory `frontend`; rama de producción `main`. **Solo `main` publica en Producción**; las ramas con pull request
  generan previews (`vercel-ignorar-rama.mjs` omite el resto de ramas).
- `verificar-entorno-build.mjs` detiene el build si faltan `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SUPABASE_URL` o
  `NEXT_PUBLIC_SUPABASE_ANON_KEY` (https públicas), o si hay secretos del servidor definidos en Vercel.
- La API solo admite por CORS el origen de producción (`FRONTEND_URL`): las previews son solo visuales.

## 7. Migraciones de producción (manuales, con autorización)

Nunca `migrate reset` ni `db push`. Cada paso que escribe requiere autorización expresa del responsable.

1. **Respaldo**: `pg_dump -Fc` con `DIRECT_URL` (`sslmode=verify-full`), SHA-256 y restauración de prueba
   (procedimiento §2).
2. **`prisma migrate status`** (solo lectura): deben salir las pendientes esperadas.
3. **Aplicar** `prisma migrate deploy`, a mano desde `backend/` con `DIRECT_URL` de producción, o con el flujo
   «Migraciones de producción» (`migraciones-produccion.yml`: solo `main`, entorno `produccion` con revisor, entradas
   `APLICAR` y `RESPALDO-VERIFICADO`). En el primer despliegue se hace a mano.
4. **`prisma migrate status`** otra vez: sin pendientes.
5. Solo entonces desplegar la API nueva (consulta tablas que antes no existían).

Reversión: volver a desplegar el commit anterior en Render y Vercel; las migraciones no se revierten solas (restaurar el
respaldo solo con autorización).
