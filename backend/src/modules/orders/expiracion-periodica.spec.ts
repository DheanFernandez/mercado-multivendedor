import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ExpirarPedidosVencidos } from './application/use-cases/gestion-pedidos.use-cases.js';
import { ExpiracionPeriodicaPedidos, intervaloExpiracionSegundos } from './orders.module.js';

const config = (v?: string) => ({ get: () => v }) as unknown as ConfigService;

describe('expiración periódica de pedidos', () => {
  afterEach(() => vi.useRealTimers());

  it('el intervalo válido va de 10 s a 24 h; fuera de eso queda desactivada', () => {
    expect(intervaloExpiracionSegundos('60')).toBe(60);
    expect(intervaloExpiracionSegundos('86400')).toBe(86_400);
    for (const v of [undefined, '', '0', '9', '86401', '-60', '6e1', ' 60']) expect(intervaloExpiracionSegundos(v), String(v)).toBeNull();
  });

  it('se pone al día al arrancar (sin esperar un intervalo) y luego repite; nunca solapa dos ciclos', async () => {
    vi.useFakeTimers();
    let enCurso = 0;
    let maximo = 0;
    let llamadas = 0;
    const expirar = {
      async ejecutar() {
        llamadas++;
        enCurso++;
        maximo = Math.max(maximo, enCurso);
        await new Promise((r) => setTimeout(r, 90_000)); // un ciclo lento, más largo que el intervalo
        enCurso--;
        return { expirados: 0 };
      },
    } as unknown as ExpirarPedidosVencidos;
    const p = new ExpiracionPeriodicaPedidos(config('60'), expirar);
    p.onModuleInit();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(llamadas).toBe(1); // puesta al día a los 5 s del arranque
    await vi.advanceTimersByTimeAsync(180_000);
    expect(maximo).toBe(1);
    expect(llamadas).toBeGreaterThanOrEqual(2);
    p.onModuleDestroy();
  });

  it('sin la variable no programa nada', async () => {
    vi.useFakeTimers();
    let llamadas = 0;
    const p = new ExpiracionPeriodicaPedidos(config(undefined), { ejecutar: async () => { llamadas++; return { expirados: 0 }; } } as unknown as ExpirarPedidosVencidos);
    p.onModuleInit();
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(llamadas).toBe(0);
  });

  it('un fallo de la base se registra y el ciclo siguiente vuelve a intentarlo', async () => {
    let llamadas = 0;
    const p = new ExpiracionPeriodicaPedidos(config('60'), { ejecutar: async () => { llamadas++; throw new Error('ECONNRESET'); } } as unknown as ExpirarPedidosVencidos);
    await p.ciclo();
    await p.ciclo();
    expect(llamadas).toBe(2);
  });
});
