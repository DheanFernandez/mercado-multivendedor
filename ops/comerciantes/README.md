# Alta de comerciantes reales

Cada comerciante tiene **su propia cuenta** (Supabase Auth), su perfil comercial y sus puestos en PostgreSQL. Los permisos
se leen siempre de la base en NestJS: el token solo identifica a la persona. Elegir «Quiero vender» en el registro **no**
concede permisos; el alta comercial la hace un administrador.

## Qué puede hacer cada rol

| Acción | Comerciante (titular) | Trabajador de puesto | Administrador |
|---|---|---|---|
| Publicar productos y cambiar precios | Solo en sus puestos | No | Sí |
| Registrar inventario | Solo en sus puestos | Solo en el puesto asignado | Consulta, no modifica |
| Ver y atender pedidos | Solo la parte de sus puestos | Solo su puesto | Consulta todos |
| Usuarios, roles, comerciantes y puestos | No (403) | No | Sí |

Comprobado con la API y PostgreSQL reales en `frontend/e2e-real/comerciantes.spec.ts`: alta desde el panel, dos
comerciantes independientes y 403 en cada intento cruzado (crear, cambiar precio, publicar o retirar, inventario, puesto,
pedidos, roles).

## Procedimiento (producción o `mercado_dev`)

1. **La persona crea su cuenta** en «Crear cuenta». Nadie la crea por ella con un correo inventado ni con una cuenta compartida.
   Queda como cliente.
2. **Un administrador** abre *Administración → Comerciantes → Dar de alta a un comerciante con cuenta*, busca la cuenta
   por nombre o correo, escribe el nombre comercial y el código y el nombre del primer puesto, revisa el resumen y pulsa
   **Dar de alta**. El sistema asigna el rol Comerciante (sin permisos de administración), registra el perfil y crea el puesto.
   Si un paso falla, el aviso indica qué quedó hecho.
3. Puestos adicionales o trabajadores: *Administración → Puestos*.
4. **El comerciante entra** con su correo y contraseña y llega a su panel: productos, inventario y pedidos de sus puestos.
5. Para suspender un negocio, usa *Comerciantes → Suspender*. Sus productos salen del catálogo y no se borra nada.

### Primer administrador

- **Producción:** la persona se registra y, desde un entorno con la `DATABASE_URL` de producción, se ejecuta
  `npm run build && npm run usuarios:promover -- <correo> ADMINISTRADOR`. Requiere autorización.
- **`mercado_dev` con Supabase real** (API en 3100): no hay registro local, porque la API se ejecuta sin la clave de
  servicio. La identidad se vincula con
  `npm run db:dev:vincular -- --auth-id <sub de Supabase> --email <correo> --nombres … --apellidos … [--rol ADMINISTRADOR]`
  (guarda: solo `127.0.0.1:55434/mercado_dev`; solo crea vínculos nuevos y nunca eleva una cuenta ya vinculada).
  El `sub` se obtiene en el panel de Supabase, en Authentication → Users, en modo lectura.

## Primer comerciante real en `mercado_dev` (paso a paso)

Se usan dos cuentas **distintas**, que crea y confirma su titular: una de administración y otra de comerciante. La cuenta
de comprador existente no se eleva.

| Paso | Quién | Acción | Verificación |
|---|---|---|---|
| 0 | Asistente | API local con Supabase Auth real (`api-auth-real`, puerto 3100) y frontend en 3002 | `GET /api/v1/salud` → 200 (UTC) |
| 1 | Titular de cada cuenta | Crea su cuenta en Supabase Auth: Dashboard → Authentication → Users → *Add user*, con su propio correo, y la confirma. La API local no tiene clave de servicio, así que «Crear cuenta» en 3002 responde 503 | — |
| 2 | Titular | Copia el *User UID* de cada cuenta (Authentication → Users). No es un secreto; nunca se comparten contraseñas ni tokens | — |
| 2b | Asistente (solo lectura) | `node ops/comerciantes/comprobar-identidad.mjs <UID admin> <UID comerciante>`: en Supabase Auth, que exista, esté confirmada y no bloqueada; en `mercado_dev`, que ni el UID ni el correo estén vinculados | Ambas «APTA para vincular» |
| 3 | Asistente, **solo con autorización expresa para ese UID como administrador** | `node ops/comerciantes/comprobar-identidad.mjs <UID admin> --vincular ADMINISTRADOR --confirmo`. Repite las comprobaciones y toma el correo de Supabase | `cd backend && node ../ops/comerciantes/verificar-cuenta-dev.mjs <correo>` → «Supabase (vinculada)», ADMINISTRADOR |
| 4 | Asistente, **solo con autorización expresa para ese UID** | `node ops/comerciantes/comprobar-identidad.mjs <UID comerciante> --vincular CLIENTE --confirmo`. Queda como cliente hasta el paso 5 | Verificador → CLIENTE |
| 5 | Administrador, en 3002 | Inicia sesión → Administración → Comerciantes → *Dar de alta a un comerciante con cuenta* (rol, perfil y primer puesto) | Verificador → COMERCIANTE, comercio y puesto activos |
| 6 | Comerciante, en 3002 | Inicia sesión con «Quiero vender» → *Mi puesto*. Crea y publica un producto, cambia su precio y registra un ingreso de stock | Verificador → productos publicados, movimientos de stock |
| 7 | Comprador (su cuenta existente) | Agrega el producto al carrito y confirma el pedido (recojo y pago presencial) | Verificador → pedidos recibidos |
| 8 | Comerciante | Panel → Pedidos: «Empezar a preparar» → «Listo» → «Entregar y cobrar» | Historial del pedido; el cobro solo aparece al entregar |
| 9 | Comerciante | Intenta abrir un puesto o producto ajeno (por ejemplo `DEMO-B2`) desde la interfaz o la URL | Interfaz sin acceso; API 403 |

**Fotografías con cuentas reales:** la subida usa Supabase Storage y la API local se ejecuta sin la clave de servicio,
así que el paso «subir foto» responde 503 en local. Para probarlo hace falta un bucket de desarrollo separado, o
autorizar el Storage de producción (no recomendado).

### Qué queda probado y con qué identidades

| Alcance | Cuentas locales (emisor de pruebas) | Supabase Auth real |
|---|---|---|
| Alta desde el panel, publicación, precio, inventario y pedidos por puesto, y 403 entre puestos | Sí (`e2e-real/comerciantes.spec.ts`) | Pendiente: pasos 3 a 9 |
| Inicio de sesión de comprador y compra | Sí | Sí (cuenta del usuario, etapa anterior) |
| Subida de fotos | Sí (con Storage simulado en las pruebas de la API) | Pendiente (Storage) |

## Recuperación de contraseña: cómo funciona y cómo diagnosticarla

El enlace del correo de Supabase sirve **una sola vez** y, con el flujo por defecto (PKCE), solo en el **mismo navegador y perfil**
donde se pidió el correo y para la **solicitud más reciente**: al pedirlo, el navegador guarda un verificador
(cookie `sb-<proyecto>-auth-token-code-verifier`) que el enlace necesita al volver a `/actualizar-contrasena?code=…`.

La librería de Supabase **ignora en silencio** un `?code=` si no encuentra ese verificador (no intenta el canje ni devuelve
error), y el enlace queda gastado aunque no se pueda usar. Por eso `/actualizar-contrasena` ahora explica la causa:

| Lo que ve | Causa | Qué hacer |
|---|---|---|
| «Enlace ya usado o caducado» · `otp_expired` | El enlace ya se abrió una vez (un segundo clic, una recarga, otra pestaña) o caducó | Pedir uno nuevo y abrirlo **una sola vez** |
| «El enlace no coincide con este navegador» · `sin_verificador` | Se abrió en otro navegador o perfil (o se borraron las cookies) | Pedir uno nuevo y abrirlo en el navegador donde se pidió |
| «El enlace no coincide con este navegador» · `bad_code_verifier` | Se pidió más de una vez y se abrió el enlace de un correo anterior | Usar solo el correo más reciente |
| «Falta el enlace de recuperación» | Se entró a la página sin enlace ni sesión | Pedir el correo desde «Recuperar contraseña» |

El «código técnico» que muestra la página es solo el nombre del error; nunca el código del enlace ni un token.

**Sin consumir correos:** `frontend/e2e-real/recuperacion.spec.ts` reproduce todos estos casos en un navegador real contra un
Supabase Auth falso local (`supabase-falso.ts`, que valida PKCE como el real).

**Opcional, más robusto (requiere permisos en Supabase; NO aplicado):** la página ya admite un enlace con `token_hash`,
que se confirma con un botón y por tanto no se gasta con un escáner de correo, una recarga ni al abrirlo en otro navegador.
Exige cambiar la plantilla «Reset Password» de Authentication → Email Templates para que el enlace sea
`{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery`.
