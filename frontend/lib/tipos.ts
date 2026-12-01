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
  imagenes: { url: string | null; textoAlternativo: string | null; orden: number }[];
  /** Spec 004, E6-B: hay al menos una unidad disponible. Opcional: falta si el servidor no pudo consultarlo. Nunca hay cantidades. */
  disponible?: boolean;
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
  imagenes: { id: string; url: string | null; textoAlternativo: string | null; orden: number; procedencia?: "PROPIA" | "AUTORIZADA" | null }[];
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

/** Existencias de un producto. `stockDisponible` = físico − reservado (lo calcula el servidor). */
export interface ExistenciasProducto {
  productoId: string;
  puestoId: string;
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
/** COBRADO_EN_PUESTO solo cuando el puesto registró la entrega; antes, el pago está pendiente. */
export type EstadoPago = "PENDIENTE_EN_PUESTO" | "COBRADO_EN_PUESTO" | "SIN_COBRO";

export interface LineaPedido {
  productoId: string;
  nombre: string;
  unidadVenta: string;
  presentacion: string | null;
  cantidad: number;
  precioUnitario: string;
  subtotal: string;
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
  metodoPago: "PRESENCIAL_AL_RECOGER";
  total: string;
  subpedidos: Subpedido[];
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
