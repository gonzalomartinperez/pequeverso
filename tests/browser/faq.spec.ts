import { expect, test } from "./fixtures";

/**
 * The FAQ is native `<details>`: the toggle is the behaviour that differs between engines, so it
 * runs on the cross-engine projects as well (`@xengine`, playwright.config.ts).
 */
test("a FAQ question toggles open and closed with its answer", {
  tag: ["@journey", "@xengine"],
}, async ({ page }) => {
  await page.goto("/grafismo-fonetico/");
  await page.waitForLoadState("networkidle");
  const summary = page.locator("#preguntas summary").first();
  const details = summary.locator("xpath=..");
  await summary.scrollIntoViewIfNeeded();
  const initiallyOpen = await details.evaluate((el) => (el as HTMLDetailsElement).open);
  // The reveal transform on the card keeps WebKit's "stable" actionability check waiting on GPU-less
  // runners; the behaviour under test is the native toggle, so click without that wait.
  await summary.click({ force: true });
  await expect(details).toHaveJSProperty("open", !initiallyOpen);
  await summary.click({ force: true });
  await expect(details).toHaveJSProperty("open", initiallyOpen);
});
