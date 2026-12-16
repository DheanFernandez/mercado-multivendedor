# Evidencia: Mercado Pago Checkout Pro en modo PRUEBA (produccion)

Fecha: 02/12/2026

## Objetivo

Activar Mercado Pago Checkout Pro en modo PRUEBA en la API de produccion (Render), para poder demostrar el flujo de pago en linea sin cobrar dinero real.

## Configuracion

- Aplicacion en Mercado Pago Developers: `mercado-multivendedor-sandbox` (producto Checkout Pro, API de Pagos, pais Peru).
- Credenciales de prueba: tienen prefijo `APP_USR-`. El codigo no valida el prefijo, por lo que se aceptan sin cambios.
- Cuentas de prueba: una de comprador y una de vendedor, creadas en el panel de Mercado Pago.
- Webhook en modo prueba:
  - Evento: "Pagos (legacy)".
  - URL: `/api/v1/pagos/webhooks/mercado-pago` (de la API en Render).
- Render: se configuraron las 5 variables `MERCADOPAGO_*`. Los valores son secretos y no se registran aqui.

## Verificacion

`GET /api/v1/pagos/disponibilidad` responde:

```json
{"mercadoPago":{"disponible":true,"entorno":"PRUEBA"}}
```

## Prueba realizada

| Dato | Valor |
|---|---|
| Fecha y hora | 02/12/2026 23:03 |
| Pedido | `PED-2NTKBKHC` |
| Puesto | B-01 Market Royers (ficticio) |
| Total | S/ 10.80 (Mango fresco S/ 5.80 en oferta + Limon fresco S/ 5.00) |
| Resultado | Pago aprobado con el comprador de prueba |
| Dinero real | Ninguno: el pago es simulado |

Los puestos y productos son datos ficticios de demostracion.

### Capturas

1. [01-pedido-pago-aprobado.png](01-pedido-pago-aprobado.png): pantalla "Mi pedido" tras el retorno de Mercado Pago, con el codigo `PED-2NTKBKHC`, el aviso "Pago de prueba aprobado" y el total S/ 10.80.
2. [02-comprobante-mercado-pago.png](02-comprobante-mercado-pago.png): comprobante de Mercado Pago del puesto B-01 Market Royers por S/ 10.80, con las cuentas de prueba (Test Test) y el numero de operacion 193034993970.

![Pedido con pago aprobado](01-pedido-pago-aprobado.png)

![Comprobante de Mercado Pago](02-comprobante-mercado-pago.png)

## Decision

**Excepcion a `render.yaml` y a `ops/despliegue/README.md`**, que indican usar sandbox solo en staging.

Se activo el sandbox en produccion para la demo de entrega. La excepcion esta protegida por la variable `MERCADOPAGO_PRUEBA_EN_PRODUCCION=si`, de modo que no se activa por accidente.

**Reversion:** borrar las 5 variables `MERCADOPAGO_*` juntas en Render. La tienda vuelve al pago presencial.
