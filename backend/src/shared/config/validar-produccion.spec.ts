import { describe, expect, it } from 'vitest';
import { problemasConfiguracionProduccion } from './validar-produccion.js';

const PROD = {
  NODE_ENV: 'production',
  SUPABASE_URL: 'https://abc.supabase.co',
  SUPABASE_JWT_SECRET: '',
  FRONTEND_URL: 'https://mercado.example.com',
  DATABASE_URL: 'postgresql://u:p@aws-0-sa-east-1.pooler.supabase.com:6543/postgres?sslmode=verify-full&sslrootcert=certs/supabase-root-2021-ca.crt',
  PEDIDOS_RESERVA_MINUTOS: '1440',
  PEDIDOS_EXPIRACION_SEGUNDOS: '60',
};

describe('problemasConfiguracionProduccion', () => {
  it('no exige nada fuera de producción', () => {
    expect(problemasConfiguracionProduccion({ NODE_ENV: 'development' })).toEqual([]);
  });

  it('acepta una configuración de producción correcta', () => {
    expect(problemasConfiguracionProduccion(PROD)).toEqual([]);
  });

  it('rechaza el emisor de tokens local de las pruebas y un secreto HS256', () => {
    const p = problemasConfiguracionProduccion({ ...PROD, SUPABASE_URL: 'http://127.0.0.1:54399', SUPABASE_JWT_SECRET: 'x'.repeat(40) });
    expect(p.join(' ')).toMatch(/SUPABASE_URL/);
    expect(p.join(' ')).toMatch(/SUPABASE_JWT_SECRET/);
  });

  it('rechaza un frontend sin https y la base local de desarrollo', () => {
    const p = problemasConfiguracionProduccion({ ...PROD, FRONTEND_URL: 'http://localhost:3001', DATABASE_URL: 'postgresql://u:p@127.0.0.1:55434/mercado_dev' });
    expect(p).toHaveLength(2);
  });

  it('exige TLS con certificado VERIFICADO hacia la base remota (nunca cifrado sin verificar)', () => {
    const base = 'postgresql://u:p@aws-0-sa-east-1.pooler.supabase.com:6543/postgres';
    const rechaza = (q: string) => expect(problemasConfiguracionProduccion({ ...PROD, DATABASE_URL: base + q }).join(' ')).toMatch(/DATABASE_URL debe verificar el certificado/);
    rechaza('');                                                       // sin TLS: viaja en claro
    rechaza('?sslmode=require');                                       // cifra sin verificar
    rechaza('?sslmode=verify-ca&sslrootcert=certs/supabase-root-2021-ca.crt');
    rechaza('?sslmode=verify-full');                                   // sin CA: no valida la cadena
    rechaza('?sslmode=require&uselibpqcompat=true');                   // libpq: require no verifica
    rechaza('?sslmode=verify-full&sslrootcert=certs/supabase-root-2021-ca.crt&uselibpqcompat=true');
    rechaza('?sslmode=verify-full&sslrootcert=certs/supabase-root-2021-ca.crt&sslaccept=accept_invalid_certs');
    rechaza('?sslmode=disable');
    expect(problemasConfiguracionProduccion({ ...PROD, DATABASE_URL: base + '?sslmode=verify-full&sslrootcert=certs/supabase-root-2021-ca.crt' })).toEqual([]);
  });

  it('la CA incluida en el repositorio es la raíz de Supabase (huella comprobada el 2026-12-02)', () => {
    const { readFileSync, existsSync } = require('node:fs');
    const { join } = require('node:path');
    const { X509Certificate } = require('node:crypto');
    const ruta = join(process.cwd(), 'certs', 'supabase-root-2021-ca.crt');
    expect(existsSync(ruta)).toBe(true);
    const cert = new X509Certificate(readFileSync(ruta));
    expect(cert.subject).toMatch(/CN=Supabase Root 2021 CA/);
    expect(cert.ca).toBe(true);
    expect(cert.fingerprint256).toBe('80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA');
  });

  it('exige las variables de pedidos: plazo de reserva y expiración periódica válidos', () => {
    const { PEDIDOS_RESERVA_MINUTOS: _r, PEDIDOS_EXPIRACION_SEGUNDOS: _e, ...sinPedidos } = PROD;
    expect(problemasConfiguracionProduccion(sinPedidos).join(' ')).toMatch(/PEDIDOS_RESERVA_MINUTOS.*PEDIDOS_EXPIRACION_SEGUNDOS/);
    for (const malo of ['0', '-5', '5', '86401', '1e3', ' 60']) {
      expect(problemasConfiguracionProduccion({ ...PROD, PEDIDOS_EXPIRACION_SEGUNDOS: malo }).join(' '), malo).toMatch(/PEDIDOS_EXPIRACION_SEGUNDOS/);
    }
    expect(problemasConfiguracionProduccion({ ...PROD, PEDIDOS_RESERVA_MINUTOS: '0' }).join(' ')).toMatch(/PEDIDOS_RESERVA_MINUTOS/);
  });

  it('no admite Mercado Pago de producción y exige confirmar los pagos de prueba', () => {
    expect(problemasConfiguracionProduccion({ ...PROD, MERCADOPAGO_ENTORNO: 'produccion' }).join(' ')).toMatch(/no está autorizado/);
    expect(problemasConfiguracionProduccion({ ...PROD, MERCADOPAGO_ENTORNO: 'prueba' }).join(' ')).toMatch(/MERCADOPAGO_PRUEBA_EN_PRODUCCION/);
    expect(problemasConfiguracionProduccion({ ...PROD, MERCADOPAGO_ENTORNO: 'prueba', MERCADOPAGO_PRUEBA_EN_PRODUCCION: 'si' })).toEqual([]);
  });
});
