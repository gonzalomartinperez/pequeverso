import { defineConfig, devices } from "@playwright/test";

/**
 * E2E runs against the assembled standalone site (`SITE_DIR`, default `site/`; build it with
 * `npm run build:site`) served by tools/serve-site.ts, the real production server (same
 * trailing-slash and 404 semantics as production) unless E2E_BASE_URL points elsewhere.
 *
 * Project sets are selected with PW_SET:
 *   pr       chromium at 390 / 768 / 1440 + reduced-motion + iPhone 15 WebKit on the `@journey` tests
 *            + Firefox and WebKit at 390 on the `@xengine` journeys (pull-request gate, default)
 *   nightly  chromium + webkit at 1440 / 1280 / 1024 / 768 / 430 / 390 / 360, plus the iPhone 15
 *            (WebKit) and Pixel 7 (Chromium) device profiles
 * responsive.spec.ts sweeps its own widths (320–1920), so it runs once per engine: in the 1440 project.
 *   visual   region screenshot baselines at 390 / 1440 (chromium, reduced motion, pinned image; WebKit text antialiasing drifts)
 *   prod     chromium-1440 smoke against a deployed origin (E2E_BASE_URL required)
 */
const set = (process.env.PW_SET ?? "pr") as "pr" | "nightly" | "visual" | "prod";
const port = Number(process.env.PORT || 3100);
const baseURL = process.env.E2E_BASE_URL || `http://localhost:${port}`;
const widths = [1440, 1280, 1024, 768, 430, 390, 360] as const;

function viewport(width: number) {
  return { width, height: width >= 1024 ? 900 : width >= 768 ? 1024 : 844 };
}

const desktopChrome = devices["Desktop Chrome"];
const desktopSafari = devices["Desktop Safari"];
const desktopFirefox = devices["Desktop Firefox"];
/** The core user journeys (testing.md, "User journeys"): tests tagged `@journey`. */
const journeys = /@journey/;
const specs = {
  functional:
    /(hub|faq|playground|smoke|csp|a11y|offer-mode|widget|commerce|consent|legal|motion|scene-gating|surfaces|navigation|tracking|lcp|responsive|text-zoom|assistant-disabled|site-analytics-dom|design-gallery)\.spec\.ts/,
  /** Frame-time, LoAF and INP specs (M2-2): the mobile project and the reduced-motion lane only. */
  interaction: /interaction\.spec\.ts/,
  visual: /visual\.spec\.ts/,
  prod: /smoke\.spec\.ts/,
};

/**
 * Firefox and WebKit at 390 (PR set): the three engine-sensitive specs in full (text zoom, painted
 * surfaces, site-analytics DOM) plus the cheap deterministic journeys tagged `@xengine` (hub door to
 * the kit, kit CTA to the Hotmart origin, FAQ toggle, age selector, consent banner and notice).
 * Playwright matches `grep` against the project, file and title, so the three whole specs stay in
 * through their file names.
 */
const crossEngine = {
  testMatch: /(text-zoom|surfaces|site-analytics-dom|hub|commerce|consent|motion|faq)\.spec\.ts/,
  grep: /@xengine|(text-zoom|surfaces|site-analytics-dom)\.spec\.ts/,
};

const projectSets = {
  pr: [
    {
      name: "firefox-390",
      use: { ...desktopFirefox, viewport: viewport(390) },
      testMatch: crossEngine.testMatch,
      grep: crossEngine.grep,
    },
    {
      name: "webkit-390",
      use: { ...desktopSafari, viewport: viewport(390) },
      testMatch: crossEngine.testMatch,
      grep: crossEngine.grep,
    },
    {
      name: "iphone-15",
      use: { ...devices["iPhone 15"] },
      testMatch: specs.functional,
      grep: journeys,
    },
    {
      name: "chromium-1440",
      use: { ...desktopChrome, viewport: viewport(1440) },
      testMatch: specs.functional,
    },
    {
      name: "chromium-768",
      use: { ...desktopChrome, viewport: viewport(768) },
      testMatch: specs.functional,
    },
    {
      name: "chromium-390",
      use: { ...devices["Pixel 7"], viewport: viewport(390) },
      testMatch: [specs.functional, specs.interaction],
    },
    {
      name: "reduced-motion",
      use: { ...desktopChrome, viewport: viewport(1280), reducedMotion: "reduce" as const },
      testMatch: /(playground|motion|a11y|smoke|interaction)\.spec\.ts/,
    },
  ],
  nightly: [
    ...widths.map((width) => ({
      name: `chromium-${width}`,
      use: { ...desktopChrome, viewport: viewport(width) },
      testMatch: specs.functional,
    })),
    ...widths.map((width) => ({
      name: `webkit-${width}`,
      use: { ...desktopSafari, viewport: viewport(width) },
      testMatch: specs.functional,
    })),
    { name: "iphone-15", use: { ...devices["iPhone 15"] }, testMatch: specs.functional },
    { name: "pixel-7", use: { ...devices["Pixel 7"] }, testMatch: specs.functional },
  ],
  visual: [390, 1440].map((width) => ({
    name: `visual-chromium-${width}`,
    use: { ...desktopChrome, viewport: viewport(width), reducedMotion: "reduce" as const },
    testMatch: specs.visual,
  })),
  prod: [
    {
      name: "prod-chromium-1440",
      use: { ...desktopChrome, viewport: viewport(1440) },
      testMatch: specs.prod,
    },
  ],
};

if (set === "prod" && !process.env.E2E_BASE_URL) {
  throw new Error("PW_SET=prod requires E2E_BASE_URL");
}

export default defineConfig({
  testDir: "tests/browser",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // Nightly sweeps two engines × seven widths on shared runners: two retries absorb timing
  // flakes (a real regression still fails all three attempts). PR runs keep one.
  retries: process.env.CI ? (set === "nightly" ? 2 : 1) : 0,
  ...(process.env.CI ? { workers: 2 } : {}),
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  timeout: 30_000,
  expect: {
    timeout: 5_000,
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.01,
      threshold: 0.25,
      animations: "disabled",
      caret: "hide",
    },
  },
  snapshotPathTemplate: "{testDir}/__screenshots__/{projectName}/{testFilePath}/{arg}{ext}",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "es-AR",
    timezoneId: "America/Argentina/Buenos_Aires",
  },
  ...(process.env.E2E_BASE_URL
    ? {}
    : {
        webServer: {
          command: "node tools/serve-site.ts",
          url: `${baseURL}/`,
          reuseExistingServer: !process.env.CI,
          env: { PORT: String(port) },
          timeout: 30_000,
        },
      }),
  projects: projectSets[set],
});
