import { expect, nudgePage, test } from "./fixtures";

/**
 * Headless WebKit on Linux (the nightly runner) renders without GPU compositing at device scale 2:
 * while the drifting page wall above the gallery is on screen the page draws about one frame per
 * second, so the rAF-driven carousel snap, dialog transitions and Playwright's stability checks
 * outlast the timeouts. The gallery and its zoom dialog are covered by every Chromium project.
 */
const WEBKIT_SOFTWARE_RENDERING =
  "headless WebKit without GPU compositing renders the landing too slowly for rAF-driven gallery assertions; covered by Chromium";

test("reveal elements are visible immediately under reduced motion", async ({ page }) => {
  await page.goto("/");
  const reduced = await page.evaluate(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  test.skip(!reduced, "only meaningful in the reduced-motion project");
  const hidden = await page.evaluate(
    () =>
      [...document.querySelectorAll<HTMLElement>("[data-reveal]")].filter(
        (el) => getComputedStyle(el).opacity === "0",
      ).length,
  );
  expect(hidden).toBe(0);
});

test("no reveal element inside the first viewport is transparent right after load", async ({
  page,
}) => {
  await page.goto("/");
  const transparent = await page.evaluate(() => {
    const fold = window.innerHeight;
    return [...document.querySelectorAll<HTMLElement>("[data-reveal]")]
      .filter((el) => {
        const rect = el.getBoundingClientRect();
        return rect.height > 0 && rect.top >= 0 && rect.bottom <= fold;
      })
      .filter((el) => Number(getComputedStyle(el).opacity) < 1)
      .map((el) => `${el.tagName.toLowerCase()}.${el.className}`);
  });
  expect(transparent).toEqual([]);
});

test("fallback path marks only elements below the fold and reveals them on scroll", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const supports = CSS.supports.bind(CSS);
    CSS.supports = ((condition: string, value?: string) =>
      /animation-timeline/.test(condition)
        ? false
        : value === undefined
          ? supports(condition)
          : supports(condition, value)) as typeof CSS.supports;
  });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const reduced = await page.evaluate(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const count = (selector: string) => page.locator(selector).count();
  if (reduced) {
    await page.waitForTimeout(500);
    expect(await count("[data-reveal-state]")).toBe(0);
    return;
  }
  await expect.poll(() => count("[data-reveal][data-reveal-state='pending']")).toBeGreaterThan(0);
  const pendingAboveFold = await page.evaluate(() => {
    const fold = window.innerHeight;
    return [...document.querySelectorAll<HTMLElement>("[data-reveal-state='pending']")].filter(
      (el) => el.getBoundingClientRect().top < fold,
    ).length;
  });
  expect(pendingAboveFold).toBe(0);
  const last = await page
    .locator("[data-reveal][data-reveal-state='pending']")
    .last()
    .elementHandle();
  if (!last) throw new Error("expected a pending element");
  // Deferred sections (content-visibility) grow as they render, so keep centring it until it is in
  // view; WebKit's minimal scrollIntoViewIfNeeded leaves it inside the observer's bottom margin.
  await expect
    .poll(async () => {
      await last.evaluate((el) => el.scrollIntoView({ block: "center" }));
      return last.getAttribute("data-reveal-state");
    })
    .toBe("visible");
  await expect
    .poll(() => last.evaluate((el) => getComputedStyle(el).opacity), { timeout: 3_000 })
    .toBe("1");
});

test("no autoplaying video anywhere on the landing", async ({ page }) => {
  await page.goto("/grafismo-fonetico/");
  await expect(page.locator("video[autoplay]")).toHaveCount(0);
});

test("videos are click-to-play with controls and a text alternative", async ({ page }) => {
  await page.goto("/grafismo-fonetico/");
  const buttons = page.locator("button[aria-label^='Reproducir']");
  await expect(buttons).toHaveCount(4);
  await expect(page.locator("video")).toHaveCount(0);
  await buttons.first().scrollIntoViewIfNeeded();
  await buttons.first().click();
  const video = page.locator("video");
  await expect(video).toHaveCount(1);
  await expect(video).toHaveAttribute("controls", "");
  await expect(video).toHaveAttribute("playsinline", "");
  await expect(page.locator("figcaption strong").first()).not.toBeEmpty();
});

test("page gallery: arrows, dots, keyboard and zoom dialog", { tag: "@journey" }, async ({
  page,
  browserName,
}) => {
  test.skip(browserName === "webkit", WEBKIT_SOFTWARE_RENDERING);
  await page.goto("/grafismo-fonetico/#paginas");
  await page.waitForLoadState("networkidle");
  const gallery = page.getByRole("region", { name: "Páginas reales del kit" });
  await expect(gallery.getByText("1 de 20")).toBeVisible();
  await gallery.getByRole("button", { name: "Página siguiente" }).click();
  await expect(gallery.getByText("2 de 20")).toBeVisible();
  await gallery.getByRole("tab", { name: "Ir a la página 5" }).click();
  await expect(gallery.getByText("5 de 20")).toBeVisible();
  await gallery.locator("button[aria-label^='Ampliar']").nth(4).click();
  const dialog = page.getByRole("dialog", { name: /Página real/ });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test.describe("page gallery scroller", () => {
  test.skip(({ browserName }) => browserName === "webkit", WEBKIT_SOFTWARE_RENDERING);

  const open = async (page: import("@playwright/test").Page) => {
    await page.goto("/grafismo-fonetico/#paginas");
    // Controls clicked before hydration do nothing.
    await page.waitForLoadState("networkidle");
    const gallery = page.getByRole("region", { name: "Páginas reales del kit" });
    await expect(gallery.getByText("1 de 20")).toBeVisible();
    return gallery;
  };

  test("scrolling the scroller updates the counter", async ({ page }) => {
    const gallery = await open(page);
    await gallery.locator("ul").evaluate((el) => {
      const second = el.children[1] as HTMLElement;
      el.scrollTo({ left: second.offsetLeft, behavior: "instant" });
    });
    await expect(gallery.getByText("2 de 20")).toBeVisible();
  });

  test("ArrowRight on the focused scroller selects slide 2 and its thumbnail", async ({ page }) => {
    const gallery = await open(page);
    await gallery.locator("ul").focus();
    await page.keyboard.press("ArrowRight");
    await expect(gallery.getByText("2 de 20")).toBeVisible();
    await expect(
      gallery.getByRole("tab", { name: "Ir a la página 2", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(gallery.locator("[role=tab][aria-selected=true]")).toHaveCount(1);
  });

  test("two quick Next clicks advance two slides", async ({ page }) => {
    const gallery = await open(page);
    const next = gallery.getByRole("button", { name: "Página siguiente" });
    await next.click();
    await next.click();
    await expect(gallery.getByText("3 de 20")).toBeVisible();
  });

  test("reduced motion makes the scroller jump", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const gallery = await open(page);
    const behavior = await gallery
      .locator("ul")
      .evaluate((el) => getComputedStyle(el).scrollBehavior);
    expect(behavior).toBe("auto");
  });

  test("focus returns to the zoom button after Escape", async ({ page }) => {
    const gallery = await open(page);
    const zoomButton = gallery.locator("button[aria-label^='Ampliar']").first();
    await zoomButton.click();
    const dialog = page.getByRole("dialog", { name: /Página real/ });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(zoomButton).toBeFocused();
  });
});

test("age selector swaps the featured worksheet and keeps a single h1", {
  tag: ["@journey", "@xengine"],
}, async ({ page, browserName }) => {
  // Headless WebKit on the runners has no GPU: the swap's view transition paints at a few frames per
  // second and times out intermittently. Chromium covers the swap at every width; the pill's checked
  // state (the real Safari bug) is fixed in AgeSelector.
  test.skip(browserName === "webkit", "view transition too slow in headless WebKit without a GPU");
  await page.goto("/grafismo-fonetico/");
  // A controlled radio clicked before hydration is reset by React to its initial state.
  await page.waitForLoadState("networkidle");
  const heading = page.locator("h1:visible");
  await expect(heading).toHaveCount(1);
  const title = await heading.textContent();
  const featured = page.locator('#hero [data-slot="front"] img');
  const before = await featured.getAttribute("alt");
  const option = page.getByRole("radio", { name: "6–7" });
  await option.click();
  await expect(option).toBeChecked();
  await expect(featured).not.toHaveAttribute("alt", before ?? "");
  await expect(page.locator("h1:visible")).toHaveCount(1);
  await expect(heading).toHaveText(title ?? "");
  await expect(page.locator("#comprar")).toHaveCount(1);
  expect(page.url()).not.toContain("?");
});

test("sticky bar stays hidden while the gallery zoom dialog is open", async ({ page }) => {
  await page.goto("/grafismo-fonetico/#paginas");
  const bar = page.getByTestId("sticky-cta");
  const offscreen = () =>
    bar.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return rect.height === 0 || rect.top >= window.innerHeight;
    });
  await page.locator("button[aria-label^='Ampliar']").first().click();
  await expect(page.getByRole("dialog", { name: /Página real/ })).toBeVisible();
  await expect.poll(offscreen, { timeout: 3_000 }).toBe(true);
  await page.keyboard.press("Escape");
});

test("hero scene: WebGL canvas mounts after the first interaction on desktop, is absent under reduced motion, and pauses", async ({
  page,
}) => {
  await page.goto("/grafismo-fonetico/");
  const stage = page.locator('#hero [data-slot="scene-stage"]');
  const reduced = await page.evaluate(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  if (reduced) {
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1_000);
    await expect(stage.locator("canvas")).toHaveCount(0);
    await expect(stage).toHaveAttribute("data-mode", "static");
    await expect(stage.getByRole("button")).toHaveCount(0);
    return;
  }
  const webgl = await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
  test.skip(!webgl, "no WebGL in this browser; the static layers are the finished fallback");
  const eligible = await page.evaluate(
    () => window.matchMedia("(pointer: fine) and (min-width: 1024px)").matches,
  );
  if (!eligible) {
    // ADR-0017: phones, coarse pointers and narrow windows keep the static starfield.
    await nudgePage(page);
    await page.waitForTimeout(2_500);
    await expect(stage.locator("canvas")).toHaveCount(0);
    await expect(stage).toHaveAttribute("data-mode", "static");
    return;
  }
  await expect(stage.locator("canvas")).toHaveCount(0);
  await nudgePage(page);
  await expect(stage.locator("canvas")).toHaveCount(1, { timeout: 10_000 });
  await expect(stage).toHaveAttribute("data-mode", "running", { timeout: 10_000 });
  expect(
    await stage.locator("canvas").evaluate((el) => el.closest("[aria-hidden='true']") !== null),
  ).toBe(true);
  const pause = stage.getByRole("button", { name: "Pausar la animación" });
  const box = await pause.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  await pause.click();
  await expect(stage).toHaveAttribute("data-mode", "paused");
  await expect(stage.getByRole("button", { name: "Reanudar la animación" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await stage.getByRole("button", { name: "Reanudar la animación" }).click();
  await expect(stage).toHaveAttribute("data-mode", "running");
});

test("gallery zoom dialog is centred in the viewport and traps focus", async ({
  page,
  browserName,
}) => {
  test.skip(browserName === "webkit", WEBKIT_SOFTWARE_RENDERING);
  // WebKit only moves focus to buttons and links with Alt+Tab (Safari's default).
  const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
  for (const [width, height] of [
    [390, 844],
    [768, 1024],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/grafismo-fonetico/#paginas");
    await page.locator("button[aria-label^='Ampliar']").first().click();
    const dialog = page.getByRole("dialog", { name: /Página real/ });
    await expect(dialog).toBeVisible();
    await expect
      .poll(() =>
        dialog.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          const dx = rect.left + rect.width / 2 - window.innerWidth / 2;
          const dy = rect.top + rect.height / 2 - window.innerHeight / 2;
          return Math.max(Math.abs(dx), Math.abs(dy));
        }),
      )
      .toBeLessThanOrEqual(2);
    const box = await dialog.boundingBox();
    expect(box && box.width <= width && box.height <= height, `@${width}: fits the viewport`).toBe(
      true,
    );
    await expect
      .poll(() => dialog.evaluate((el) => el.contains(document.activeElement)))
      .toBe(true);
    await page.keyboard.press(tab);
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
});

test("videos are labelled illustrative; the carousel is labelled as the kit's real pages", async ({
  page,
}) => {
  await page.goto("/grafismo-fonetico/");
  const figures = page.locator("#videos figure");
  await expect(figures).toHaveCount(4);
  for (const figure of await figures.all()) {
    await expect(figure).toContainText("Video ilustrativo");
    await expect(figure.getByRole("button", { name: /video ilustrativo/i })).toHaveCount(1);
  }
  const gallery = page.getByRole("region", { name: /Páginas reales/ });
  await expect(gallery).toHaveCount(1);
  await expect(gallery.getByText("Página real 1 de 20")).toBeVisible();
});

test("the sunrise glow is static under reduced motion and scroll-driven otherwise", async ({
  page,
}) => {
  await page.goto("/grafismo-fonetico/");
  const sunrise = page.locator("#metodo [data-slot=sunrise]");
  await expect(sunrise).toHaveCount(1);
  await expect(sunrise).toHaveAttribute("aria-hidden", "true");
  const reduced = await page.evaluate(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const opacity = () => sunrise.evaluate((el) => Number(getComputedStyle(el).opacity));
  if (reduced) {
    expect(await opacity()).toBe(1);
    return;
  }
  const driven = await page.evaluate(() => CSS.supports("animation-timeline: view()"));
  test.skip(!driven, "view timelines are not supported by this engine");
  expect(await opacity()).toBeLessThan(1);
  await sunrise.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect.poll(opacity).toBeGreaterThan(0.5);
});

test.describe("see-inside walkthrough", () => {
  test("four real pages with captions; the sticky stage exists only where it can animate", async ({
    page,
  }) => {
    await page.goto("/grafismo-fonetico/");
    const walk = page.locator("[data-slot=walkthrough]");
    await expect(walk.locator("[data-slot=walkthrough-step]")).toHaveCount(4);
    await expect(walk.locator("figcaption")).toHaveCount(4);
    const wide = (page.viewportSize()?.width ?? 0) >= 1024;
    const state = await page.evaluate(() => ({
      reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
      scrollDriven:
        CSS.supports("animation-timeline: view()") && CSS.supports("timeline-scope: --a"),
      tall: innerHeight >= 640,
    }));
    const staged = wide && state.tall && !state.reduced && state.scrollDriven;
    const stage = walk.locator("[data-slot=walkthrough-stage]");
    expect(await stage.evaluate((el) => getComputedStyle(el).display !== "none")).toBe(staged);
    // The stage is decorative: nothing in it is exposed to assistive technology.
    await expect(stage).toHaveAttribute("aria-hidden", "true");
  });

  test("scrolling a step crossfades the sticky sheet with opacity and transform only", async ({
    page,
  }) => {
    await page.goto("/grafismo-fonetico/");
    const ready = await page.evaluate(
      () =>
        innerWidth >= 1024 &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches &&
        innerHeight >= 640 &&
        CSS.supports("animation-timeline: view()") &&
        CSS.supports("timeline-scope: --a"),
    );
    test.skip(!ready, "needs a wide viewport, motion allowed and scroll-driven animation");
    const sheets = page.locator("[data-slot=walkthrough-sheet]");
    const opacities = () =>
      sheets.evaluateAll((all) => all.map((el) => Number(getComputedStyle(el).opacity)));
    await expect(page.locator(".pv-walk-frame").first()).toBeHidden();
    expect((await opacities())[0]).toBeGreaterThan(0.9);
    const stageTop = () =>
      page
        .locator("[data-slot=walkthrough-stage]")
        .evaluate((el) => el.getBoundingClientRect().top);
    for (const index of [0, 1, 2, 3]) {
      await page
        .locator("[data-slot=walkthrough-step]")
        .nth(index)
        .evaluate((el) => {
          el.scrollIntoView({ block: "center", behavior: "instant" });
        });
      // The sheet of the step in the middle of the viewport is the dominant one.
      await expect
        .poll(async () => {
          const now = await opacities();
          return now.indexOf(Math.max(...now));
        })
        .toBe(index);
      expect(Math.max(...(await opacities()))).toBeGreaterThan(0.9);
      // From the second step on, the stage is pinned just below the header.
      if (index > 0) {
        expect(await stageTop()).toBeGreaterThan(0);
        expect(await stageTop()).toBeLessThan(200);
      }
    }
    const properties: string[] = [];
    for (const sheet of await sheets.all()) {
      properties.push(
        ...(await sheet.evaluate((el) =>
          el
            .getAnimations()
            .flatMap((animation) =>
              (animation.effect as KeyframeEffect)
                .getKeyframes()
                .flatMap((frame) => Object.keys(frame)),
            )
            .filter((key) => !["offset", "easing", "composite", "computedOffset"].includes(key)),
        )),
      );
    }
    expect([...new Set(properties)].sort()).toEqual(["opacity", "transform"]);
  });
});
