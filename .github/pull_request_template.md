## Qué cambia y por qué

<!-- Una o dos frases. Enlace a la especificación o issue si existe. -->

## Destino

- [ ] `feat/*` o `fix/*` → `develop` (integración)
- [ ] `develop` → `main` (**producción**: tras el merge, Render y Vercel despliegan solos cuando pasa el CI)

## Verificación

- [ ] El CI (`ci-ok`) está en verde
- [ ] Probé el cambio (describa cómo, o adjunte capturas si cambia la interfaz)

## Riesgos de producción (marque lo que aplique y complete)

- [ ] **Migración de base de datos** — nombres: …  · ¿borra o reescribe datos? … · respaldo hecho antes de aplicarla: …
      (las migraciones se aplican aparte con el flujo «Migraciones de producción»; este PR no las ejecuta)
- [ ] **Variables de entorno nuevas** (solo nombres, nunca valores): …
- [ ] **Imágenes o textos nuevos** con autor y licencia registrados en su `procedencia.json`
- [ ] **Pagos**: no activa cobros reales ni expone credenciales de Mercado Pago

## Seguridad y limpieza

- [ ] No incluye credenciales, tokens, archivos `.env`, volcados de base de datos ni datos personales de pruebas
- [ ] Los commits no llevan `Co-Authored-By` ni atribución a herramientas de IA (lo comprueba el CI)
