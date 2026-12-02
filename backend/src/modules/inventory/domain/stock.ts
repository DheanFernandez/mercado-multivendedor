import { ESCALA, aMilis, deMilis } from '../../../shared/domain/cantidad.js';
import { StockFisicoInsuficienteError, StockInsuficienteError } from './errors.js';

export { MAX_CANTIDAD } from '../../../shared/domain/cantidad.js';

/**
 * Existencias de un producto en su puesto. Invariante: 0 ≤ reservado ≤ físico. Objeto inmutable.
 * Las cantidades admiten hasta 3 decimales (kg, L) y se operan SIEMPRE en milésimas enteras: sin error de coma flotante.
 * Las mismas reglas las impone PostgreSQL de forma atómica (UPDATE condicional + CHECK sobre NUMERIC); aquí son la referencia ejecutable.
 */
export class Stock {
  private constructor(private readonly fisicoMilis: number, private readonly reservadoMilis: number) {}

  static de(fisico: number, reservado: number): Stock {
    const f = aMilis(fisico);
    const r = aMilis(reservado);
    if (r < 0 || r > f) throw new Error('Invariante de stock violada: 0 ≤ reservado ≤ físico.');
    return new Stock(f, r);
  }
  static vacio = () => new Stock(0, 0);

  get fisico(): number { return deMilis(this.fisicoMilis); }
  get reservado(): number { return deMilis(this.reservadoMilis); }
  get disponible(): number { return deMilis(this.fisicoMilis - this.reservadoMilis); }

  reservar(cantidad: number, productoId?: string): Stock {
    const c = aMilis(cantidad);
    if (c > this.fisicoMilis - this.reservadoMilis) throw new StockInsuficienteError(productoId);
    return new Stock(this.fisicoMilis, this.reservadoMilis + c);
  }
  liberar(cantidad: number): Stock { return Stock.de(deMilis(this.fisicoMilis), deMilis(this.reservadoMilis - aMilis(cantidad))); }
  /** Venta de unidades ya reservadas: baja físico y reservado a la vez (no descuenta dos veces). */
  vender(cantidad: number): Stock {
    const c = aMilis(cantidad);
    return Stock.de(deMilis(this.fisicoMilis - c), deMilis(this.reservadoMilis - c));
  }
  /** Variación del stock físico (ingreso, devolución o ajuste con signo). */
  variarFisico(delta: number): Stock {
    const nuevo = this.fisicoMilis + aMilis(delta);
    if (nuevo < this.reservadoMilis) throw new StockFisicoInsuficienteError();
    return new Stock(nuevo, this.reservadoMilis);
  }
}

export const MILESIMAS_POR_UNIDAD = ESCALA;
