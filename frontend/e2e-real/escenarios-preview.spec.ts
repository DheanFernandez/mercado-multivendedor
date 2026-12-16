import { type Page, expect, test } from "@playwright/test";

/**
 * Carrusel de vista previa (4 escenarios fotográficos estáticos, autoría sin verificar), en 1440, 768 y 390 px contra el
 * servidor de desarrollo. Comprueba funcionamiento, accesibilidad, transición suave, «reducir movimiento», encuadre sin
 * deformar y que el resto de la aplicación no se ve afectado. Ver playwright.preview.config.ts.
 */
const TITULOS = ["Verduras frescas", "Frutas de calidad", "Variedad de productos", "Menestras y granos"];
const region = (page: Page) => page.getByRole("region", { name: "Mensajes del mercado" });
const titulo = (page: Page) => region(page).getByRole("heading", { level: 2 });

async function abrir(page: Page) {
  await page.goto("/");
  await region(page).waitFor({ timeout: 60_000 });
  // Un clic antes de hidratar se pierde: la barra de progreso es de React (no existe en el HTML del servidor).
  await expect(region(page).getByRole("button", { name: "Pausar el carrusel" })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(800);
  await page.mouse.move(0, 0);
}

test("cuatro escenarios, una sola imagen cada uno, sin video, con texto alternativo y aviso de autoría pendiente", async ({ page }, info) => {
  await abrir(page);
  const slides = region(page).getByRole("group", { includeHidden: true });
  await expect(slides).toHaveCount(4);
  for (let i = 0; i < 4; i++) expect(await slides.nth(i).locator("img").count(), `diapositiva ${i + 1}`).toBe(1);
  expect(await region(page).locator("video").count()).toBe(0);
  for (const alt of [/coliflores, zanahorias, pimientos/, /plátanos, arándanos, sandía/, /Canasta de mimbre/, /menestras/]) {
    await expect(region(page).getByRole("img", { name: alt, includeHidden: true })).toHaveCount(1);
  }
  await expect(titulo(page)).toHaveText(TITULOS[0]!);
  await expect(region(page)).toContainText("autoría por confirmar");
  await expect(region(page).getByRole("link")).toHaveCount(0); // sin autor ni enlace inventados
  // La foto activa cargó de verdad.
  const cargada = await region(page).locator('[aria-roledescription="diapositiva"]:not([aria-hidden="true"]) img').evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0);
  expect(cargada).toBe(true);
  await info.attach(`inicio-${info.project.name}`, { body: await page.screenshot({ clip: { x: 0, y: 0, width: info.project.use.viewport!.width, height: 900 } }), contentType: "image/png" });
});

test("las imágenes no se deforman: object-fit cover con el enfoque de cada pantalla", async ({ page }, info) => {
  await abrir(page);
  const movil = info.project.use.viewport!.width < 640;
  const r = await region(page).locator('[aria-roledescription="diapositiva"]:not([aria-hidden="true"]) img').evaluate((i: HTMLImageElement) => {
    const c = getComputedStyle(i);
    return { ajuste: c.objectFit, posicion: c.objectPosition, ratioReal: +(i.naturalWidth / i.naturalHeight).toFixed(3) };
  });
  expect(r.ajuste).toBe("cover");
  expect(r.posicion).toBe(movil ? "50% 62%" : "50% 62%"); // escena 1: mismo enfoque vertical en ambos
  expect(r.ratioReal).toBeGreaterThan(0.6); // 853 × 1280: vertical, por eso se encuadra
  // Escena 2: el enfoque es distinto según la pantalla.
  await region(page).getByRole("button", { name: "Mostrar mensaje 2 de 4" }).click();
  const pos2 = await region(page).locator('[aria-roledescription="diapositiva"]:not([aria-hidden="true"]) img').evaluate((i: HTMLImageElement) => getComputedStyle(i).objectPosition);
  expect(pos2).toBe(movil ? "50% 58%" : "50% 62%");
});

test("avanza solo (~6 s) con fundido suave, se pausa con el botón y vuelve al primero", async ({ page }) => {
  await abrir(page);
  await expect(titulo(page)).toHaveText(TITULOS[0]!);
  // Cada imagen dura entre 5 y 7 s.
  const t0 = Date.now();
  await expect(titulo(page)).toHaveText(TITULOS[1]!, { timeout: 9_000 });
  const segundos = (Date.now() - t0) / 1000;
  expect(segundos).toBeGreaterThan(4.5);
  expect(segundos).toBeLessThan(8);
  // Fundido: a mitad de la transición la nueva diapositiva no es ni transparente ni opaca.
  await region(page).getByRole("button", { name: "Mostrar mensaje 3 de 4" }).click();
  await page.waitForTimeout(250);
  const opacidad = await region(page).getByRole("group", { includeHidden: true }).nth(2).evaluate((e) => +getComputedStyle(e).opacity);
  expect(opacidad).toBeGreaterThan(0.05);
  expect(opacidad).toBeLessThan(0.95);
  // Pausa manual.
  await region(page).getByRole("button", { name: "Pausar el carrusel" }).click();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(7_500);
  await expect(titulo(page)).toHaveText(TITULOS[2]!);
  await region(page).getByRole("button", { name: "Reanudar el carrusel" }).click();
  await page.mouse.move(0, 0); // con el puntero encima el carrusel no avanza (WCAG 2.2.2): se aparta
  await expect(titulo(page)).toHaveText(TITULOS[3]!, { timeout: 9_000 });
  await expect(titulo(page)).toHaveText(TITULOS[0]!, { timeout: 9_000 });
});

test("accesibilidad: región, diapositivas inertes, botones con nombre, teclado y pausa por foco", async ({ page }) => {
  await abrir(page);
  await expect(region(page)).toHaveAttribute("aria-roledescription", "carrusel");
  const inertes = await region(page).getByRole("group", { includeHidden: true }).evaluateAll((els) => els.map((e) => ({ oculta: e.getAttribute("aria-hidden"), inerte: e.hasAttribute("inert") })));
  expect(inertes.filter((x) => x.oculta === "true" && x.inerte)).toHaveLength(3);
  expect(inertes.filter((x) => x.oculta === "false")).toHaveLength(1);
  await expect(region(page).getByRole("heading", { level: 2 })).toHaveCount(1);
  for (const n of [1, 2, 3, 4]) await expect(region(page).getByRole("button", { name: `Mostrar mensaje ${n} de 4` })).toBeVisible();
  await expect(region(page).getByRole("button", { name: "Pausar el carrusel" })).toBeVisible();
  // Teclado.
  await region(page).getByRole("button", { name: "Mostrar mensaje 1 de 4" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(titulo(page)).toHaveText(TITULOS[1]!);
  await page.keyboard.press("ArrowLeft");
  await expect(titulo(page)).toHaveText(TITULOS[0]!);
  // Con el foco dentro no avanza solo (WCAG 2.2.2).
  await page.waitForTimeout(7_500);
  await expect(titulo(page)).toHaveText(TITULOS[0]!);
  // Anillo de foco visible.
  const contorno = await region(page).getByRole("button", { name: "Pausar el carrusel" }).evaluate((b: HTMLElement) => {
    b.focus();
    const c = getComputedStyle(b);
    return c.outlineStyle !== "none" || c.boxShadow !== "none";
  });
  expect(contorno).toBe(true);
});

test("con «reducir movimiento»: no avanza solo, sin botón de pausa y sin transición", async ({ browser }, info) => {
  const contexto = await browser.newContext({ viewport: info.project.use.viewport, reducedMotion: "reduce", locale: "es-PE", baseURL: info.project.use.baseURL });
  const page = await contexto.newPage();
  await page.goto("/");
  await region(page).waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1_500);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(8_000);
  await expect(titulo(page)).toHaveText(TITULOS[0]!);
  await expect(region(page).getByRole("button", { name: /Pausar el carrusel/ })).toHaveCount(0);
  const dur = await region(page).getByRole("group", { includeHidden: true }).first().evaluate((e) => getComputedStyle(e).transitionDuration);
  expect(dur).toBe("0s");
  await region(page).getByRole("button", { name: "Mostrar mensaje 2 de 4" }).click(); // sigue siendo navegable a mano
  await expect(titulo(page)).toHaveText(TITULOS[1]!);
  await contexto.close();
});

test("el resto de la aplicación no se ve afectado: sin desbordes y catálogo intacto", async ({ page }) => {
  await abrir(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Productos frescos del mercado");
  await expect(page.getByRole("region", { name: "Por qué comprar aquí" })).toBeVisible();
  await page.goto("/catalogo");
  await expect(page.getByRole("heading", { name: "Catálogo de productos" })).toBeVisible();
  await expect(page.locator('[aria-roledescription="carrusel"]')).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Palta fuerte" })).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
