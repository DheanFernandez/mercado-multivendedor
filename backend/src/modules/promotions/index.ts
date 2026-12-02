/** API pública del módulo Promociones: lo único que otros módulos pueden importar. */
export { ObtenerPromocionesVigentes } from './application/use-cases/promociones.use-cases.js';
export { aplicarPromociones, porcentajeAhorro, precioConDescuento, vigente } from './domain/aplicar-promociones.js';
export type { LineaCompra, LineaConPromocion, PromocionVigente, Regalo, ResultadoPromociones, TipoPromocion } from './domain/aplicar-promociones.js';
