import { expect, test } from "./fixtures";

const routes = [
  "/",
  "/grafismo-fonetico/",
  "/imprime-y-juega/",
  "/grafismo-fonetico/gracias/",
  "/soporte/",
  "/privacidad/",
];
// Not in production until the M7 promotion: production-daily (PW_SET=prod) would go red. Move into
// `routes` at M7.
const pendingRoutes = ["/accesibilidad/"];

for (const route of [...routes, ...pendingRoutes]) {
  test(`renders ${route} with one h1 and complete landmarks`, async ({ page }) => {
    test.skip(
      process.env.PW_SET === "prod" && pendingRoutes.includes(route),
      "not in production until M7",
    );
    const response = await page.goto(route);
    expect(response?.status()).toBe(200);
    await expect(page.locator("h1:visible")).toHaveCount(1);
    await expect(page.locator("main#contenido")).toBeVisible();
    await expect(page.getByRole("banner")).toBeVisible();
    await expect(page.getByRole("contentinfo")).toBeVisible();
    await expect(page.locator('a[href="/"]').first()).toBeVisible();
  });
}

for (const route of ["/", "/grafismo-fonetico/"]) {
  test(`${route} never shows paid extras before purchase (only the kit and its included bonuses)`, async ({
    page,
  }) => {
    await page.goto(route);
    const html = await page.content();
    expect(html).not.toMatch(/Imprime y Juega/i);
    expect(html).not.toMatch(/opcional/i);
  });
}

test("unknown route returns a real 404 with navigation", { tag: "@journey" }, async ({ page }) => {
  const response = await page.goto("/esta-ruta-no-existe/");
  expect(response?.status()).toBe(404);
  await expect(page.locator("h1")).toContainText("no existe");
  await expect(page.locator('a[href="/grafismo-fonetico/"]').first()).toBeVisible();
});

test("non-slash URL redirects to the trailing-slash canonical", async ({ request }) => {
  const response = await request.get("/grafismo-fonetico", { maxRedirects: 0 });
  expect([301, 308]).toContain(response.status());
  expect(response.headers().location).toMatch(/\/grafismo-fonetico\/$/);
});

test("no horizontal overflow at the current viewport", async ({ page }) => {
  for (const route of ["/", "/grafismo-fonetico/", "/imprime-y-juega/"]) {
    await page.goto(route);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${route} overflows horizontally`).toBeLessThanOrEqual(0);
  }
});

test("the Meta CAPI relay is mounted: 204 without a token, 400 on an empty batch with one; no-store, POST only", async ({
  request,
}) => {
  const response = await request.post("/api/meta/events/", {
    headers: { "content-type": "application/json" },
    data: { events: [] },
  });
  expect([204, 400]).toContain(response.status());
  if (response.status() === 400) expect(await response.json()).toEqual({ error: "events" });
  expect(response.headers()["cache-control"]).toBe("no-store");
  expect(response.headers()["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
  const get = await request.get("/api/meta/events/");
  expect(get.status()).toBe(405);
});

test("the health endpoint reports the built revision, ready, uncached and without secrets", async ({
  request,
}) => {
  const response = await request.get("/api/health/");
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toBe("no-store");
  const body = await response.json();
  expect(body).toMatchObject({ status: "ok", ready: true });
  expect(Object.keys(body).sort()).toEqual(["builtAt", "ready", "revision", "status"]);
  expect(body.revision).toMatch(/^[0-9a-f]{7,40}$/);
  expect((await request.post("/api/health/")).status()).toBe(405);
});
