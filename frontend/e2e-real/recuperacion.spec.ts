import { type Page, expect, test } from "@playwright/test";
import { type SupabaseFalso, iniciarSupabaseFalso } from "./supabase-falso";

/**
 * Recuperación de contraseña de punta a punta en un navegador REAL (cookies, redirecciones y almacenamiento reales), contra
 * un Supabase Auth FALSO local que valida PKCE como el real. Ninguna petición sale a Supabase ni se envía un correo.
 *
 * Casos reales que se reprodujeron: el enlace del correo se usa una sola vez; con PKCE solo sirve en el navegador y perfil
 * donde se pidió y para la solicitud más reciente; una página que descarta el error obliga a adivinar la causa.
 */
const APP = process.env.APP_RECUPERACION ?? "http://localhost:3220";
const EMAIL = "admin@prueba.local";
let sb: SupabaseFalso;

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  sb = await iniciarSupabaseFalso(54399); // es el origen de Supabase con el que se compiló el frontend de pruebas
});
test.afterAll(async () => {
  await sb.cerrar();
});

async function pedirCorreo(page: Page) {
  await page.goto(`${APP}/recuperar-contrasena`);
  await page.getByLabel("Correo electrónico").fill(EMAIL);
  await page.getByRole("button", { name: "Enviar enlace" }).click();
  await expect(page.getByText("Si el correo está registrado")).toBeVisible();
}
const ultimoEnlace = () => sb.enlaces[sb.enlaces.length - 1]!;
const campoNueva = (page: Page) => page.getByLabel("Nueva contraseña (mínimo 8 caracteres)");
async function guardar(page: Page, clave: string) {
  await campoNueva(page).fill(clave);
  await page.getByLabel("Confirmar contraseña").fill(clave);
  await page.getByRole("button", { name: "Guardar contraseña" }).click();
}

test("mismo navegador: el enlace se canjea UNA vez, se ve la cuenta y la contraseña se actualiza", async ({ browser }) => {
  const c = await browser.newContext();
  const page = await c.newPage();
  const antes = { ...sb.contadores };
  await pedirCorreo(page);
  expect(sb.contadores.solicitudes - antes.solicitudes).toBe(1);

  await page.goto(ultimoEnlace()); // /verify del Supabase falso → 302 → /actualizar-contrasena?code=…
  await expect(campoNueva(page)).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(EMAIL)).toBeVisible();
  expect(sb.contadores.canjesPkce - antes.canjesPkce).toBe(1);
  expect(sb.contadores.canjesPkceCorrectos - antes.canjesPkceCorrectos).toBe(1);
  expect(page.url()).not.toContain("code="); // el código no queda en la barra de direcciones

  await guardar(page, "Clave-solo-de-prueba-1");
  await expect(page).not.toHaveURL(/actualizar-contrasena/);
  expect(sb.contadores.contrasenas - antes.contrasenas).toBe(1);
  await c.close();
});

test("segundo clic en el mismo enlace: explica que ya se usó (otp_expired), sin culpar al navegador", async ({ browser }) => {
  const c = await browser.newContext();
  const page = await c.newPage();
  await pedirCorreo(page);
  const enlace = ultimoEnlace();
  await page.goto(enlace);
  await expect(campoNueva(page)).toBeVisible({ timeout: 15000 });
  await page.goto(enlace); // el segundo clic: el Supabase real responde otp_expired
  await expect(page.getByRole("heading", { name: "Enlace ya usado o caducado" })).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("Código técnico: otp_expired")).toBeVisible();
  await expect(page.getByRole("link", { name: "Solicitar un enlace nuevo" })).toBeVisible();
  await c.close();
});

test("otro navegador o perfil (sin verificador PKCE): indica que debe abrirse donde se pidió y no canjea nada", async ({ browser }) => {
  const a = await browser.newContext();
  await pedirCorreo(await a.newPage());
  const enlace = ultimoEnlace();
  const antes = { ...sb.contadores };

  const b = await browser.newContext(); // otro perfil: sin las cookies de A
  const pagina = await b.newPage();
  await pagina.goto(enlace);
  await expect(pagina.getByRole("heading", { name: "El enlace no coincide con este navegador" })).toBeVisible({ timeout: 15000 });
  await expect(pagina.getByText(/mismo navegador y perfil donde pidió el correo/)).toBeVisible();
  await expect(pagina.getByText("Código técnico: sin_verificador")).toBeVisible();
  // El cliente de Supabase ni siquiera intenta el canje sin verificador: ninguna petición llegó a /token.
  expect(sb.contadores.canjesPkce - antes.canjesPkce).toBe(0);
  expect(pagina.url()).not.toContain("code=");
  await a.close();
  await b.close();
});

test("pidió dos veces: el enlace del primer correo ya no coincide con el verificador guardado", async ({ browser }) => {
  const c = await browser.newContext();
  const page = await c.newPage();
  await pedirCorreo(page);
  const primero = ultimoEnlace();
  await pedirCorreo(page); // la segunda solicitud sobrescribe el verificador del navegador
  const antes = { ...sb.contadores };
  await page.goto(primero);
  await expect(page.getByRole("heading", { name: "El enlace no coincide con este navegador" })).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("Código técnico: bad_code_verifier")).toBeVisible();
  expect(sb.contadores.canjesPkceCorrectos - antes.canjesPkceCorrectos).toBe(0);
  await c.close();
});

test("plantilla con token_hash: abrir el enlace NO lo consume; se confirma con un botón y la recarga no lo gasta", async ({ browser }) => {
  const c = await browser.newContext(); // sin solicitud previa: token_hash no necesita verificador ni el mismo navegador
  const page = await c.newPage();
  const antes = { ...sb.contadores };
  const enlace = sb.correoConTokenHash(EMAIL, `${APP}/actualizar-contrasena`);

  await page.goto(enlace);
  await expect(page.getByRole("button", { name: "Continuar" })).toBeVisible({ timeout: 15000 });
  await page.reload();
  await expect(page.getByRole("button", { name: "Continuar" })).toBeVisible();
  expect(sb.contadores.verifyOtp - antes.verifyOtp).toBe(0); // un escáner o una recarga no lo consumen

  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(campoNueva(page)).toBeVisible({ timeout: 15000 });
  expect(sb.contadores.verifyOtpCorrectos - antes.verifyOtpCorrectos).toBe(1);
  expect(page.url()).not.toContain("token_hash");
  await guardar(page, "Clave-solo-de-prueba-2");
  await expect(page).not.toHaveURL(/actualizar-contrasena/);
  expect(sb.contadores.contrasenas - antes.contrasenas).toBe(1);

  const d = await browser.newContext();
  const otra = await d.newPage();
  await otra.goto(enlace); // el mismo enlace, ya usado
  await otra.getByRole("button", { name: "Continuar" }).click();
  await expect(otra.getByRole("heading", { name: "Enlace ya usado o caducado" })).toBeVisible({ timeout: 15000 });
  await c.close();
  await d.close();
});

test("sin enlace ni sesión: explica de dónde se llega a esta página", async ({ browser }) => {
  const c = await browser.newContext();
  const page = await c.newPage();
  await page.goto(`${APP}/actualizar-contrasena`);
  await expect(page.getByRole("heading", { name: "Falta el enlace de recuperación" })).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("link", { name: "Pedir un enlace" })).toBeVisible();
  await c.close();
});
