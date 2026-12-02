import { describe, expect, it } from 'vitest';
import { problemasConfiguracionProduccion } from './validar-produccion.js';

const PROD = {
  NODE_ENV: 'production',
  SUPABASE_URL: 'https://abc.supabase.co',
  SUPABASE_JWT_SECRET: '',
  FRONTEND_URL: 'https://mercado.example.com',
  DATABASE_URL: 'postgresql://u:p@aws-0-sa-east-1.pooler.supabase.com:6543/postgres',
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
