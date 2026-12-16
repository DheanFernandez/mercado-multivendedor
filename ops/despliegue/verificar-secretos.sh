#!/bin/sh
# Impide que un commit lleve credenciales, volcados de base de datos o archivos de entorno. Lo ejecuta el trabajo
# «secretos» de .github/workflows/ci.yml en cada pull request y se puede usar a mano antes de publicar:
#     sh ops/despliegue/verificar-secretos.sh            # archivos versionados
#     sh ops/despliegue/verificar-secretos.sh --local    # además, los archivos nuevos que Git aún no sigue
# Solo muestra archivo y línea, NUNCA el valor encontrado. Sale con 1 si encuentra algo.
set -u
cd "$(git rev-parse --show-toplevel)" || exit 2

lista() {
  git ls-files
  [ "${1:-}" = "--local" ] && git ls-files --others --exclude-standard
  return 0
}
archivos=$(lista "${1:-}" | sort -u | while IFS= read -r f; do [ -f "$f" ] && printf '%s\n' "$f"; done)
fallos=0
fallo() { printf 'ERROR: %s\n' "$1"; fallos=$((fallos + 1)); }

# 1) Archivos que nunca deben versionarse (se admiten las plantillas .env.example).
sobrantes=$(printf '%s\n' "$archivos" | grep -E '(^|/)\.env($|\.)' | grep -vE '\.env\.example$')
[ -n "$sobrantes" ] && { fallo "archivos de entorno versionados:"; printf '  %s\n' $sobrantes; }
volcados=$(printf '%s\n' "$archivos" | grep -iE '\.(dump|backup|bak|pgdump|pem|p12|pfx)$|(^|/)id_(rsa|ed25519)$|\.key$')
[ -n "$volcados" ] && { fallo "volcados, claves o certificados privados versionados:"; printf '  %s\n' $volcados; }

# 2) Patrones de credenciales (se ignoran binarios y bloqueos de dependencias).
revisar() { # $1 = descripción, $2 = expresión regular, $3 = (opcional) filtro de líneas permitidas
  hallazgos=$(printf '%s\n' "$archivos" | grep -vE '\.(webp|png|jpe?g|ico|woff2?|mp4|webm|pdf|tar|bundle)$|package-lock\.json$' \
    | xargs -d '\n' grep -InE "$2" 2>/dev/null | cut -d: -f1,2 | sort -u)
  if [ -n "${3:-}" ] && [ -n "$hallazgos" ]; then # descarta ubicaciones cuyo archivo coincide con el filtro permitido
    hallazgos=$(printf '%s\n' "$hallazgos" | grep -vE "$3")
  fi
  [ -n "$hallazgos" ] && { fallo "$1 (archivo:línea):"; printf '  %s\n' $hallazgos; }
  return 0
}
revisar 'token JWT (claves de Supabase)' 'eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}'
PRUEBAS='\.(spec|test)\.(ts|tsx|mjs):[0-9]+$|/test/' # ubicaciones «archivo:línea» de pruebas, que pueden usar valores ficticios
revisar 'clave secreta de Supabase' 'sb_secret_[A-Za-z0-9_-]{16,}' "$PRUEBAS"
revisar 'credencial de Mercado Pago' 'APP_USR-[0-9A-Za-z-]{20,}|TEST-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}'
revisar 'token de GitHub o clave de AWS' 'gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}'
revisar 'clave privada' '-----BEGIN [A-Z ]*PRIVATE KEY-----'
# Cadenas de conexión con contraseña hacia un servidor que no es local. Las pruebas usan valores ficticios y quedan fuera.
revisar 'cadena de conexión con contraseña' 'postgres(ql)?://[^:@/[:space:]<]+:[^@[:space:]<*]{4,}@[^[:space:]]*(supabase|pooler|amazonaws|render|neon|aiven|railway)' "$PRUEBAS"

if [ "$fallos" -gt 0 ]; then
  echo "Se encontraron $fallos problema(s). Quite el secreto, rótelo en su proveedor si llegó a publicarse y vuelva a intentar."
  exit 1
fi
echo "Sin credenciales, volcados ni archivos de entorno en $(printf '%s\n' "$archivos" | wc -l | tr -d ' ') archivos revisados."
