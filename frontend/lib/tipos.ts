export type Rol = "CLIENTE" | "COMERCIANTE" | "TRABAJADOR_PUESTO" | "ADMINISTRADOR";

export interface Perfil {
  id: string;
  email: string;
  nombres: string;
  apellidos: string;
  telefono: string | null;
  rol: Rol;
  estado: string;
  creadoEn?: string;
}

export interface Categoria {
  id: string;
  nombre: string;
  slug: string;
  descripcion: string | null;
  activa: boolean;
}

export interface Comerciante {
  id: string;
  usuarioId: string;
  nombreComercial: string;
  estado: string;
  creadoEn: string;
}

export interface Puesto {
  id: string;
  comercianteId: string;
  codigo: string;
  nombre: string;
  estado: string;
  creadoEn?: string;
}

/** Usuario TRABAJADOR_PUESTO asignado a un puesto por la administración (inventario y lectura de productos). */
export interface AsignacionTrabajador {
  puestoId: string;
  usuarioId: string;
  asignadoPorId: string;
  creadoEn: string;
}

export interface Pagina<T> {
  datos: T[];
  pagina: number;
  limite: number;
  total: number;
  totalPaginas: number;
}

export type EstadoPublicacion = "BORRADOR" | "PUBLICADO" | "DESACTIVADO";
/** ILUSTRATIVA: imagen ilustrativa o generada con IA; nunca se presenta como fotografía real del producto del puesto. */
export type ProcedenciaImagen = "PROPIA" | "AUTORIZADA" | "ILUSTRATIVA";

/**
 * Promoción vigente que ve el público. PRECIO_OFERTA: precio rebajado. REGALO: al comprar `compraMinima` se entrega `cantidadRegalo`
 * del producto `beneficio`. DESCUENTO_OTRO: al comprar `compraMinima`, `beneficio` lleva `porcentajeDescuento` %.
 */
export interface OfertaPublica {
  tipo: "PRECIO_OFERTA" | "REGALO" | "DESCUENTO_OTRO";
  /** Importe exacto en soles («6.90»). */
  precioOferta?: string;
  porcentajeAhorro?: number;
  compraMinima?: number;
  cantidadRegalo?: number;
  porcentajeDescuento?: number;
  beneficio?: { productoId: string; nombre: string; unidadVenta: string };
  vigenteHasta: string | null;
}

/** Promoción de un producto, tal como la ve su comerciante. */
export interface Promocion {
  id: string;
  productoId: string;
  productoNombre: string;
  tipo: OfertaPublica["tipo"];
  precioOferta: string | null;
  compraMinima: number | null;
  productoBeneficio: { id: string; nombre: string; unidadVenta: string } | null;
  cantidadRegalo: number | null;
  porcentajeDescuento: number | null;
  vigenteHasta: string | null;
  activa: boolean;
  /** Activa y sin vencer hoy. */
  vigente: boolean;
  actualizadoEn: string;
}

/** Producto del catálogo público (solo publicados). El precio es texto con 2 decimales: no se opera con floats. */
export interface ProductoCatalogo {
  id: string;
  nombre: string;
  descripcion: string | null;
  precio: string;
  unidadVenta: string;
  presentacion: string | null;
  categoria: { id: string; nombre: string; slug: string };
  puesto: { id: string; codigo: string; nombre: string };
  imagenes: { url: string | null; textoAlternativo: string | null; orden: number; /** Imagen ilustrativa o generada con IA: no es una foto real del producto. */ ilustrativa?: boolean }[];
  /** Spec 004, E6-B: hay al menos una unidad disponible. Opcional: falta si el servidor no pudo consultarlo. Nunca hay cantidades. */
  disponible?: boolean;
  /** Promoción vigente (precio de oferta, regalo o descuento en otro producto). */
  oferta?: OfertaPublica;
}

/** Producto en el panel del comerciante. */
export interface Producto {
  id: string;
  puestoId: string;
  categoriaId: string;
  nombre: string;
  descripcion: string | null;
  precio: string;
  unidadVenta: string;
  presentacion: string | null;
  estado: EstadoPublicacion;
  imagenes: { id: string; url: string | null; textoAlternativo: string | null; orden: number; procedencia?: ProcedenciaImagen | null }[];
  creadoEn: string;
}

// ───── Carrito multivendedor (contrato: specs/002-carrito/contracts/api-carrito.md) ─────

export type EstadoLinea = "OK" | "NO_DISPONIBLE" | "STOCK_INSUFICIENTE";

/** Línea del carrito. Los importes son texto exacto de la API ("12.50"): la interfaz nunca los suma ni multiplica. */
export interface LineaCarrito {
  productoId: string;
  nombre: string | null;
  unidadVenta: string | null;
  presentacion: string | null;
  cantidad: number;
  precioUnitario: string | null;
  subtotal: string | null;
  /** Precio por unidad antes de la promoción (se muestra tachado). null si no hay promoción. */
  precioLista: string | null;
  /** Promoción aplicada («Oferta», «Regalo por tu compra de …»). */
  promocion: string | null;
  /** Producto entregado sin costo por una promoción: no se edita ni se quita. */
  esRegalo: boolean;
  estado: EstadoLinea;
  /** Unidades disponibles hoy. */
  disponible: number;
}

export interface GrupoPuesto {
  puesto: { id: string; codigo: string | null; nombre: string | null };
  items: LineaCarrito[];
  subtotal: string;
}

export interface Carrito {
  puestos: GrupoPuesto[];
  total: string;
  totalProductos: number;
  /** true si alguna línea no se puede comprar tal cual (producto no disponible o cantidad sobre el stock). */
  requiereRevision: boolean;
}

// ───── Inventario del comerciante (backend: modules/inventory; HU14, HU15) ─────

export type TipoMovimientoManual = "INGRESO" | "DEVOLUCION" | "AJUSTE";
export type TipoMovimiento = TipoMovimientoManual | "VENTA" | "RESERVA" | "LIBERACION";

/** Existencias de un producto, en SU unidad de venta (kg, manojos…; hasta 3 decimales en kg y L). `stockDisponible` = físico − reservado (lo calcula el servidor). */
export interface ExistenciasProducto {
  productoId: string;
  puestoId: string;
  unidadVenta?: string;
  stockFisico: number;
  stockReservado: number;
  stockDisponible: number;
}

export interface MovimientoInventario {
  id: string;
  tipo: TipoMovimiento;
  variacionFisica: number;
  variacionReservada: number;
  stockFisicoDespues: number;
  stockReservadoDespues: number;
  motivo: string | null;
  actorId: string | null;
  referencia: string | null;
  creadoEn: string;
}

// ───── Pedidos (recojo en el puesto y pago presencial; backend: modules/orders) ─────

export type EstadoSubpedido = "ESPERANDO_PAGO" | "PAGO_APROBADO" | "EN_PREPARACION" | "LISTO_PARA_RETIRO" | "ENTREGADO" | "EXPIRADO" | "CANCELADO";
export type EstadoGeneral = EstadoSubpedido | "MIXTO";
/**
 * Cobro de la parte de un puesto. COBRADO_EN_PUESTO solo cuando el puesto registró la entrega; PAGADO_EN_LINEA cuando
 * Mercado Pago confirmó el cobro (el backend lo consulta a su API); REEMBOLSO_EN_LINEA si esa parte se canceló después.
 */
export type EstadoPago = "PENDIENTE_EN_PUESTO" | "COBRADO_EN_PUESTO" | "SIN_COBRO" | "PAGADO_EN_LINEA" | "REEMBOLSO_EN_LINEA";

export interface LineaPedido {
  productoId: string;
  nombre: string;
  unidadVenta: string;
  presentacion: string | null;
  cantidad: number;
  precioUnitario: string;
  subtotal: string;
  /** Precio antes de la promoción (instantánea); null si no hubo. */
  precioLista?: string | null;
  promocion?: string | null;
  /** Línea entregada sin costo como parte de una promoción. */
  regalo?: boolean;
}

export interface Subpedido {
  id: string;
  puesto: { id: string; codigo: string; nombre: string };
  estado: EstadoSubpedido;
  pago: EstadoPago;
  subtotal: string;
  lineas: LineaPedido[];
  historial: { estadoAnterior: EstadoSubpedido | null; estadoNuevo: EstadoSubpedido; origen: string; creadoEn: string }[];
}

export interface Pedido {
  id: string;
  codigo: string;
  creadoEn: string;
  recogerAntesDe: string;
  estadoGeneral: EstadoGeneral;
  modalidad: "RECOJO_EN_PUESTO";
  /** MERCADO_PAGO solo cuando el pago en línea fue aprobado. */
  metodoPago: "PRESENCIAL_AL_RECOGER" | "MERCADO_PAGO";
  total: string;
  subpedidos: Subpedido[];
}

// ───── Pagos en línea (backend: modules/payments; Mercado Pago, SOLO entorno de PRUEBA) ─────

export type EstadoPagoEnLinea = "PENDIENTE" | "EN_PROCESO" | "APROBADO" | "RECHAZADO" | "EXPIRADO" | "CANCELADO" | "REEMBOLSADO";

export interface PagoEnLinea {
  id: string;
  pedidoId: string;
  estado: EstadoPagoEnLinea;
  /** PRUEBA: credenciales de prueba, dinero simulado. */
  entorno: "PRUEBA" | "PRODUCCION";
  monto: string;
  moneda: "PEN";
  montoReembolsado: string;
  /** Enlace de Checkout Pro mientras se puede pagar. */
  urlCheckout: string | null;
  venceEn: string;
  actualizadoEn: string;
}

export interface DisponibilidadPagos {
  mercadoPago: { disponible: boolean; entorno: "PRUEBA" | null };
}

export interface ResumenPedido {
  id: string;
  codigo: string;
  creadoEn: string;
  estadoGeneral: EstadoGeneral;
  total: string;
  puestos: number;
}

/** Lo que recibe el puesto: solo su parte del pedido. */
export interface SubpedidoRecibido extends Subpedido {
  pedido: { id: string; codigo: string; creadoEn: string; recogerAntesDe: string; modalidad: string; metodoPago: string };
}
