import { chromium, webkit } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
const browserType = process.env.PLAYWRIGHT_BROWSER === "webkit" ? webkit : chromium;
const browser = await browserType.launch({ headless: true, ...(browserType === chromium && executablePath ? { executablePath } : {}) });
await mkdir("test-results", { recursive: true });
const results = [];
const errors = [];
let cancelledRscRequests = 0;
const page = await browser.newPage();
page.setDefaultTimeout(10000);
page.on("pageerror", error => errors.push(error.message));
page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
page.on("requestfailed", request => {
  // Next cancels speculative RSC fetches when navigation supersedes them.
  // HTTP failures and all other network errors remain failures of this test.
  if (request.failure()?.errorText === "net::ERR_ABORTED" && new URL(request.url()).searchParams.has("_rsc")) {cancelledRscRequests++;return;}
  errors.push(`Request failed: ${new URL(request.url()).pathname}`);
});
page.on("response", response => { if (response.status() >= 400 && !response.url().endsWith("/rota-inexistente-qa")) errors.push(`HTTP ${response.status()}: ${response.url()}`); });
const base = process.env.PREVIEW_URL || "http://127.0.0.1:3000";
try {
  for (const width of [320, 375, 390, 430, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : width === 375 ? 667 : width === 390 ? 844 : 900 });
    const response = await page.goto(base, { waitUntil: "domcontentloaded" });
    assert.equal(response.status(), 200);
    await page.evaluate(() => document.fonts.ready);
    await page.locator(".section-reveal").first().waitFor({ state: "attached" });
    await page.locator(".hero-photo img").waitFor();
    await page.evaluate(async () => {
      const images = [...document.images].filter(image => !image.closest("dialog"));
      images.forEach(image => { image.loading = "eager"; });
      await Promise.all(images.map(image => image.decode()));
    });
    // Measure the approved resting layout after its entrance animation finishes.
    // Checking during translateY(8px) caused intermittent mobile CTA failures.
    await page.locator(".hero-copy").evaluate(async element => {
      await Promise.all(element.getAnimations().map(animation => animation.finished));
    });
    const metrics = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      images: [...document.images].filter(image => !image.closest("dialog") && (!image.complete || !image.naturalWidth)).map(image => image.src),
    }));
    assert.ok(metrics.document <= width, `Overflow at ${width}: ${metrics.document}`);
    assert.equal(metrics.images.length, 0, `Images failed at ${width}: ${metrics.images}`);
    const heroLayout = await page.evaluate(() => {
      const hero = document.querySelector(".hero").getBoundingClientRect();
      const header = document.querySelector(".site-header").getBoundingClientRect();
      const title = document.querySelector(".hero h1");
      const titleBox = title.getBoundingClientRect();
      return {
        gap: hero.top - header.bottom,
        height: hero.height,
        titleLines: titleBox.height / parseFloat(getComputedStyle(title).lineHeight),
        centered: Math.abs((titleBox.left + titleBox.right) / 2 - (hero.left + hero.right) / 2),
        background: getComputedStyle(document.body).backgroundColor,
        headerBackground: getComputedStyle(document.querySelector(".site-header")).backgroundColor,
        radius: getComputedStyle(document.querySelector(".hero")).borderBottomLeftRadius,
      };
    });
    assert.equal(heroLayout.gap, 0, `Header/hero gap at ${width}`);
    assert.ok(heroLayout.titleLines <= 2.05, `Hero title wraps at ${width}`);
    assert.ok(heroLayout.centered <= 1, `Hero title off-center at ${width}`);
    assert.equal(heroLayout.background, "rgb(255, 255, 255)");
    assert.equal(heroLayout.headerBackground, "rgb(247, 235, 216)");
    assert.ok(parseFloat(heroLayout.radius) >= 48);
    if (width === 390) assert.ok(heroLayout.height >= 600 && heroLayout.height <= 720);
    const clippedLabels = await page.locator(".category-label").evaluateAll(items => items.filter(element => element.scrollWidth > element.clientWidth).map(element => element.textContent));
    assert.deepEqual(clippedLabels, [], `Category labels clipped at ${width}`);
    assert.equal(await page.locator("body").evaluate(element => /[\p{Emoji_Presentation}\uFE0F\u200D]/u.test(element.innerText)), false, "No emojis in interface");
    if (width <= 430) {
      const smallTargets = await page.locator("main button, main a[href], .site-header button, .site-header a[href], .site-footer a[href]").evaluateAll(elements => elements.filter(element => {
        if (element.closest("dialog:not([open]), [hidden]")) return false;
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && (rect.width < 44 || rect.height < 44);
      }).map(element => element.textContent || element.getAttribute("aria-label")));
      assert.deepEqual(smallTargets, [], `Small touch targets at ${width}`);
    }
    if (width <= 430) {
      assert.ok(await page.locator(".hero-photo").evaluate(element => element.getBoundingClientRect().top < innerHeight), `Hero photo below first viewport at ${width}`);
      assert.ok(await page.locator(".hero-cta").evaluate(element => element.getBoundingClientRect().bottom < innerHeight));
      await page.getByRole("button", { name: "Abrir menu" }).click();
      await page.waitForFunction(() => Number(getComputedStyle(document.querySelector(".mobile-menu-panel")).opacity) === 1);
      assert.equal(await page.evaluate(() => getComputedStyle(document.body).overflow), "hidden");
      assert.equal(await page.locator("main").evaluate(element => element.inert), true);
      const menuOverflow = await page.locator(".mobile-menu-panel").evaluate(element => element.scrollWidth > element.clientWidth);
      assert.equal(menuOverflow, false, `Menu overflow at ${width}`);
      const ctaFits = await page.locator(".mobile-menu-actions .button-primary").evaluate(element => {
        const panel = element.closest(".mobile-menu-panel").getBoundingClientRect();
        const button = element.getBoundingClientRect();
        return button.bottom <= panel.bottom && button.left >= 0 && button.right <= innerWidth;
      });
      assert.equal(ctaFits, true, `Reservation CTA clipped at ${width}`);
      await page.locator(".mobile-menu-actions .button-primary").focus();
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement.classList.contains("brand-link")), true, "Trap keyboard focus in menu");
      await page.screenshot({ path: `test-results/menu-${width}.png` });
      await page.getByRole("button", { name: "Fechar menu" }).click();
      assert.equal(await page.locator(".mobile-menu-layer").isVisible(), true, "Keep menu mounted during exit");
      await page.waitForTimeout(90);
      const exitOpacity = await page.locator(".mobile-menu-panel").evaluate(element => Number(getComputedStyle(element).opacity));
      assert.ok(exitOpacity > 0 && exitOpacity < 1, `Menu exit must animate at ${width}`);
      await page.locator(".mobile-menu-layer").waitFor({ state: "hidden" });
      await page.waitForFunction(() => getComputedStyle(document.body).overflow !== "hidden");
      assert.equal(await page.evaluate(() => getComputedStyle(document.body).overflow), "visible");
      assert.equal(await page.locator("main").evaluate(element => element.inert), false);
      assert.equal(await page.evaluate(() => document.activeElement.classList.contains("menu-toggle")), true);
      await page.getByRole("button", { name: "Abrir menu" }).click();
      await page.waitForFunction(() => Number(getComputedStyle(document.querySelector(".mobile-menu-panel")).opacity) === 1);
      await page.locator(".mobile-menu-overlay").click({ position: { x: 10, y: await page.locator(".mobile-menu-layer").evaluate(element => element.clientHeight - 12) } });
      await page.locator(".mobile-menu-layer").waitFor({ state: "hidden" });
    }
    for (const section of await page.locator("main > section").all()) {
      await section.scrollIntoViewIfNeeded();
      await page.waitForFunction(element => !element.classList.contains("reveal-pending"), await section.elementHandle());
    }
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await page.waitForFunction(() => [...document.querySelectorAll(".section-reveal")].every(element => Number(getComputedStyle(element).opacity) === 1));
    await page.screenshot({ path: `test-results/home-${width}.png`, fullPage: true });
    results.push({ width, overflow: false, images: "ok" });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("navigation", { name: "Menu principal mobile" }).getByRole("link", { name: "Como funciona" }).click();
  assert.equal(await page.getByRole("button", { name: "Abrir menu" }).getAttribute("aria-expanded"), "false");
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.keyboard.press("Escape");
  assert.equal(await page.getByRole("button", { name: "Abrir menu" }).getAttribute("aria-expanded"), "false");
  await page.getByRole("button", { name: "Para quando é sua festa?" }).click();
  const dateDialog = page.getByRole("dialog", { name: "Quando vamos comemorar?" });
  await dateDialog.getByLabel("Data da festa").fill("2027-12-18");
  await dateDialog.getByRole("button", { name: "Explorar decorações" }).click();
  await dateDialog.waitFor({ state: "hidden" });
  assert.ok(await page.getByRole("button", { name: "18 de dezembro de 2027" }).count());
  await page.getByRole("button", { name: "Ver todas as decorações" }).click();
  const catalog = await page.locator(".product-card").evaluateAll(cards => cards.map(card => ({ categoryId: card.dataset.categoryId, name: card.querySelector("h3").textContent })));
  const firstCategory = page.locator(".category-card").first();
  if (await firstCategory.count()) {
    const categoryId = await firstCategory.getAttribute("data-category-id");
    await firstCategory.click();
    await page.waitForFunction(() => document.querySelector('.catalog-state')?.getAttribute('aria-busy') === 'false');
    assert.equal(await page.locator(".product-card").count(),catalog.filter(p=>p.categoryId===categoryId).length);
  }
  const allFilter = page.getByRole("button", { name: "Todas", exact: true });
  if (await allFilter.count()) {await allFilter.click();await page.waitForFunction(() => document.querySelector('.catalog-state')?.getAttribute('aria-busy') === 'false');assert.equal(await page.locator(".product-card").count(),catalog.length);}
  await page.getByRole("button", { name: "Abrir carrinho", exact: true }).filter({visible:true}).click();
  const cartDialog = page.getByRole("dialog",{name:"Sua festa, no carrinho"});
  await cartDialog.waitFor();await page.keyboard.press("Escape");
  assert.equal(await cartDialog.evaluate(element=>element.open),true,"Retain modal during exit");await cartDialog.waitFor({state:"hidden"});
  if (await page.locator(".category-track").count()) {await page.locator(".category-track").evaluate(element=>{element.scrollLeft=element.scrollWidth;});}
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Buscar decorações", exact: true }).filter({ visible: true }).click();
  await page.getByLabel("Qual tema você procura?").fill("tema-inexistente-qa");
  assert.equal(await page.locator(".search-results a").count(), 0);
  await page.keyboard.press("Escape");
  const searchDialog=page.getByRole("dialog",{name:"Encontre sua decoração"});
  // Chromium first clears a nonempty native search input, then closes the dialog.
  if(await searchDialog.isVisible()) {assert.equal(await page.getByLabel("Qual tema você procura?").inputValue(),"");await page.keyboard.press("Escape");}
  await searchDialog.waitFor({state:"hidden"});
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Minha reserva", exact: true }).filter({ visible: true }).click();
  await page.getByRole("dialog", { name: "Sua próxima comemoração" }).waitFor({ state: "visible" });
  await page.keyboard.press("Escape");
  await page.getByRole("dialog", { name: "Sua próxima comemoração" }).waitFor({ state: "hidden" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.keyboard.press("Tab");
  // Also verify the link's focus styling when the browser's Tab order skips links.
  if (browserType === webkit) await page.locator(".skip-link").focus();
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "Pular para o conteúdo");
  assert.notEqual(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), "none");
  await page.locator(".category-card").first().hover();
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".category-card img")).transform !== "none");
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), "auto");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Abrir menu" }).click();
  assert.equal(await page.locator(".mobile-menu-panel").evaluate(element => getComputedStyle(element).transitionDuration), "0s");
  await page.keyboard.press("Escape");
  await page.locator(".mobile-menu-layer").waitFor({ state: "hidden" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator("body").evaluate(element => { element.style.fontSize = "200%"; document.documentElement.style.fontSize = "200%"; });
  const zoomOverflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  assert.equal(zoomOverflow, false, "Overflow with enlarged text");
  const missing = await page.request.get(`${base}/rota-inexistente-qa`);
  assert.equal(missing.status(), 404);
  assert.deepEqual(errors, []);
  await writeFile("test-results/report.json", JSON.stringify({ results, interactions: "passed", keyboard: "passed", reducedMotion: "passed", enlargedText: "passed", cancelledRscRequests, errors }, null, 2));
  console.log(JSON.stringify({ viewports: results.length, interactions: "passed", errors }, null, 2));
} finally {
  await browser.close();
}
