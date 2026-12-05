import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

/**
 * The state gallery (`/_design`) exists only in the verification build (`npm run
 * test:browser:design-gallery`). Against the publishable export these tests are skipped; the
 * absence is proven by tools/check-design-gallery-disabled.ts and `assistant-disabled`-style specs.
 * The full visual and axe matrix over the gallery is M5 work.
 */
test.skip(
  !process.env.DESIGN_GALLERY_E2E,
  "needs the gallery build (npm run build:design-gallery)",
);

test("renders every block, is noindex and stays out of the sitemap", async ({ page, request }) => {
  await page.route("**/hotmart-checkout-elements.js", (route) => route.abort());
  await page.goto("/_design/");
  await expect(page.locator("meta[name=robots]")).toHaveAttribute("content", /noindex/);
  for (const block of [
    "buttons",
    "ramps",
    "badges",
    "notices",
    "skeleton",
    "banners",
    "sticky",
    "widget",
  ])
    await expect(page.locator(`[data-gallery-block=${block}]`)).toHaveCount(1);
  await expect(page.locator("[data-gallery-row^=button-]")).toHaveCount(14);
  await expect(page.locator("#hotmart-sales-funnel")).toHaveCount(1);
  await expect(page.getByTestId("widget-fallback")).toBeVisible();
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).not.toContain("_design");
});

test("has no WCAG 2.2 AA violations", async ({ page }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/hotmart-checkout-elements.js", (route) => route.abort());
  await page.goto("/_design/");
  await expect(page.getByTestId("widget-fallback")).toBeVisible();
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
});

test("button states: aria-disabled and loading stay focusable and block activation", async ({
  page,
}) => {
  await page.route("**/hotmart-checkout-elements.js", (route) => route.abort());
  await page.goto("/_design/");
  const row = page.locator("[data-gallery-row=button-sticker]").first();
  const blocked = row.getByRole("button", { name: "Aria-disabled" });
  await expect(blocked).toHaveAttribute("aria-disabled", "true");
  await blocked.focus();
  await expect(blocked).toBeFocused();
  await expect(blocked).toHaveCSS("opacity", "0.55");
  const loading = row.getByRole("button", { name: "Cargando" });
  await expect(loading).toHaveAttribute("aria-busy", "true");
  await expect(loading).toHaveAttribute("aria-disabled", "true");
  await expect(loading.locator("[data-slot=button-spinner]")).toHaveCount(1);
});

test("button states: sticker presses onto its slab and primary scales on press", async ({
  page,
}) => {
  await page.goto("/_design/");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const sticker = page
    .locator("[data-gallery-row=button-sticker] button[data-slot=cta-button]")
    .first();
  const rest = await sticker.evaluate((el) => getComputedStyle(el).boxShadow);
  const box = await sticker.boundingBox();
  if (!box) throw new Error("sticker has no box");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect.poll(() => sticker.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe(rest);
  await expect(sticker).toHaveCSS("translate", /2px/);
  await page.mouse.up();
  const primary = page
    .locator("[data-gallery-row=button-primary] button[data-slot=cta-button]")
    .first();
  const pbox = await primary.boundingBox();
  if (!pbox) throw new Error("primary has no box");
  await page.mouse.move(pbox.x + pbox.width / 2, pbox.y + pbox.height / 2);
  await page.mouse.down();
  await expect(primary).toHaveCSS("scale", /0\.97/);
  await page.mouse.up();
});
