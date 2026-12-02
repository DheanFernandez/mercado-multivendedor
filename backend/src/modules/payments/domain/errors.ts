import { ErrorDeConflicto, ErrorNoAutenticado, ErrorNoEncontrado, ErrorServicioNoDisponible } from '../../../shared/domain/errors.js';

/** Mercado Pago no está configurado (faltan credenciales de prueba o el entorno no es «prueba»). */
export class PagosEnLineaNoDisponiblesError extends ErrorServicioNoDisponible {
  constructor() {
    super('El pago con Mercado Pago no está disponible en este momento. Puede pagar al recoger en cada puesto.');
  }
}

/** La pasarela no respondió o respondió con un error temporal. Nada se cobró desde la plataforma. */
export class PasarelaNoDisponibleError extends ErrorServicioNoDisponible {
  constructor(detalle: string) {
    super(`Mercado Pago no respondió (${detalle}). Intente de nuevo en unos minutos.`);
  }
}

/** La pasarela rechazó la solicitud (4xx): datos inválidos o credenciales sin permiso. */
export class PasarelaRechazoSolicitudError extends ErrorDeConflicto {
  constructor(readonly estadoHttp: number, detalle: string) {
    super(`Mercado Pago rechazó la solicitud (${estadoHttp}): ${detalle}`);
  }
}

export class PagoNoEncontradoError extends ErrorNoEncontrado {
  constructor() {
    super('El pedido no tiene un pago en línea.');
  }
}

export class PedidoNoPagableError extends ErrorDeConflicto {
  constructor(motivo: string) {
    super(motivo);
  }
}

export class PedidoYaPagadoError extends ErrorDeConflicto {
  constructor() {
    super('El pedido ya está pagado.');
  }
}

export class FirmaInvalidaError extends ErrorNoAutenticado {
  constructor(motivo: string) {
    super(`Notificación rechazada: firma no válida (${motivo}).`);
  }
}
