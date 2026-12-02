/**
 * Guarda de arranque en producción (cierre del MVP, 2026-11-29). En `NODE_ENV=production` la API no arranca si su
 * configuración permitiría aceptar sesiones de un emisor que no es Supabase o servir a un origen inseguro:
 * - `SUPABASE_URL` debe ser https y no local (el emisor de tokens de las pruebas vive en 127.0.0.1).
 * - `SUPABASE_JWT_SECRET` debe estar vacío: en producción las sesiones se verifican con las claves públicas (JWKS, ES256).
 * - `FRONTEND_URL` debe ser https (CORS restringido a ese único origen).
 * - `DATABASE_URL` debe existir y no apuntar a la base local de desarrollo o de pruebas.
 * - `PEDIDOS_RESERVA_MINUTOS` y `PEDIDOS_EXPIRACION_SEGUNDOS` deben ser válidas (pedidos y su expiración).
 * - `DATABASE_URL` remota debe verificar el certificado del servidor: solo se admite `sslmode=verify-full` con `sslrootcert`.
 *   Quedan rechazados `sslmode` más débiles, `uselibpqcompat` (en pg 8 hace que `require` no verifique) y `sslaccept=accept_invalid_certs`.
 * - Mercado Pago (2026-12-02): `MERCADOPAGO_ENTORNO=produccion` no está autorizado; `prueba` (dinero simulado) solo con
 *   `MERCADOPAGO_PRUEBA_EN_PRODUCCION=si`, para que un despliegue público nunca ofrezca pagos de prueba por descuido.
 * Devuelve la lista de problemas (vacía si todo está bien); `main.ts` aborta si hay alguno.
 */
export function problemasConfiguracionProduccion(env: Record<string, string | undefined>): string[] {
  if (env['NODE_ENV'] !== 'production') return [];
  const problemas: string[] = [];
  const esLocal = (u: URL) => ['localhost', '127.0.0.1', '[::1]', '0.0.0.0'].includes(u.hostname);
  const url = (nombre: string): URL | null => {
    try {
      return new URL(env[nombre] ?? '');
    } catch {
      return null;
    }
  };

  const supabase = url('SUPABASE_URL');
  if (!supabase || supabase.protocol !== 'https:' || esLocal(supabase)) problemas.push('SUPABASE_URL debe ser la URL https del proyecto de Supabase (no un emisor local).');
  if ((env['SUPABASE_JWT_SECRET'] ?? '').trim() !== '') problemas.push('SUPABASE_JWT_SECRET debe estar vacío en producción: las sesiones se verifican con JWKS.');
  const frontend = url('FRONTEND_URL');
  if (!frontend || frontend.protocol !== 'https:' || esLocal(frontend)) problemas.push('FRONTEND_URL debe ser el origen https del frontend (CORS).');
  // Pedidos: sin plazo de reserva no se pueden crear (503); sin expiración, lo no recogido deja el stock reservado.
  if (!/^[1-9][0-9]{0,7}$/.test(env['PEDIDOS_RESERVA_MINUTOS'] ?? '')) problemas.push('PEDIDOS_RESERVA_MINUTOS debe ser un número entero de minutos (plazo para recoger el pedido).');
  // Las fotos de producción van a Supabase Storage: el almacenamiento en disco local es solo para desarrollo.
  if ((env['ALMACEN_LOCAL_DIR'] ?? '').trim() !== '') problemas.push('ALMACEN_LOCAL_DIR no se admite en producción: las fotos se guardan en Supabase Storage.');
  const exp = env['PEDIDOS_EXPIRACION_SEGUNDOS'] ?? '';
  if (!/^[1-9][0-9]{1,4}$/.test(exp) || Number(exp) > 86_400) problemas.push('PEDIDOS_EXPIRACION_SEGUNDOS debe estar entre 10 y 86400 (expiración periódica de pedidos no recogidos).');
  const mp = (env['MERCADOPAGO_ENTORNO'] ?? '').trim().toLowerCase();
  if (mp === 'produccion' || mp === 'producción') problemas.push('MERCADOPAGO_ENTORNO=produccion no está autorizado (credenciales reales y modelo de distribución pendientes de aprobación).');
  else if (mp !== '' && (env['MERCADOPAGO_PRUEBA_EN_PRODUCCION'] ?? '').trim() !== 'si') problemas.push('MERCADOPAGO_ENTORNO=prueba en producción exige MERCADOPAGO_PRUEBA_EN_PRODUCCION=si (los pagos serían simulados).');
  const db = url('DATABASE_URL');
  if (!db || esLocal(db) || /mercado_(dev|test)$/.test(db.pathname)) problemas.push('DATABASE_URL debe apuntar a la base de producción (no a mercado_dev ni mercado_test locales).');
  // TLS hacia la base remota: sin cifrado o sin verificación del certificado, la contraseña y los datos viajan expuestos.
  if (db && !esLocal(db)) {
    const modo = db.searchParams.get('sslmode') ?? '';
    const verificado = modo === 'verify-full' && (db.searchParams.get('sslrootcert') ?? '').trim() !== '';
    const debil = db.searchParams.has('uselibpqcompat') || (db.searchParams.get('sslaccept') ?? '').toLowerCase() === 'accept_invalid_certs';
    if (!verificado || debil) problemas.push('DATABASE_URL debe verificar el certificado de Supabase: use sslmode=verify-full&sslrootcert=certs/supabase-root-2021-ca.crt, sin uselibpqcompat ni sslaccept=accept_invalid_certs.');
  }
  return problemas;
}
