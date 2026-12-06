import { mkdirSync, readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, type Request, test } from "@playwright/test";
import { grafismoResources } from "../../content/es/products/grafismo-fonetico/resources.ts";

const API = "https://127.0.0.1:8217";
const SHOTS = "test-results-assistant/screenshots";
mkdirSync(SHOTS, { recursive: true });

const launcher = (page: Page) => page.getByTestId("assistant-launcher");
const panel = (page: Page) => page.getByTestId("assistant-panel");
const composer = (page: Page) => panel(page).getByRole("textbox", { name: "Escribe tu pregunta" });
const isMobile = (name: string) => name.includes("mobile");
/**
 * Where interactive tests start. Headless WebKit on Linux paints the hub and landing's decorative
 * layers at about 1 frame per second in software (Chromium about 12; both 59 on /soporte/, measured
 * 2026-10-05), which starves Playwright's stability checks. WebKit therefore exercises the assistant
 * on /soporte/, which is also an assistant route; Chromium and Firefox cover the hub and landing.
 */
const start = (project: string, path: string) =>
  project.startsWith("webkit") ? "/soporte/" : path;

function apiCalls(page: Page): Request[] {
  const calls: Request[] = [];
  page.on("request", (request) => {
    if (request.url().startsWith(API)) calls.push(request);
  });
  return calls;
}

async function openPanel(page: Page) {
  await launcher(page).click();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page)).toHaveAttribute("data-phase", /ready|completed|expired/);
}

async function ask(page: Page, question: string) {
  await composer(page).fill(question);
  await composer(page).press("Enter");
}

async function shot(page: Page, project: string, name: string) {
  await page.screenshot({ path: `${SHOTS}/${project}-${name}.png`, animations: "disabled" });
}

// The verification build carries a fake Meta Pixel id (as CI does): Meta hosts are always aborted,
// and every test except the consent one starts with a stored rejection, so no pixel code runs.
test.beforeEach(async ({ context }, info) => {
  await context.route(/^https:\/\/([a-z0-9-]+\.)*facebook\.(com|net)\//, (route) => route.abort());
  if (info.title.includes("consent")) return;
  await context.addInitScript(() => {
    window.localStorage.setItem(
      "pv_consent",
      JSON.stringify({
        version: 3,
        analytics: false,
        marketing: false,
        updatedAt: "2026-10-05T00:00:00Z",
      }),
    );
  });
});

test.describe("native assistant (enabled verification build, fixture API)", () => {
  for (const [path, visible] of [
    ["/", true],
    ["/grafismo-fonetico/", true],
    ["/soporte/", true],
    ["/imprime-y-juega/", false],
    ["/grafismo-fonetico/gracias/", false],
    ["/privacidad/", false],
    ["/terminos/", false],
  ] as const) {
    test(`stays idle before opening on ${path} (${visible ? "eligible" : "excluded"})`, async ({
      page,
    }) => {
      const calls = apiCalls(page);
      await page.goto(path);
      if (visible) await expect(launcher(page)).toBeVisible();
      else await expect(launcher(page)).toBeHidden();
      await page.waitForTimeout(500);
      expect(calls, "no session or API call before the visitor opens the assistant").toHaveLength(
        0,
      );
    });
  }

  test("launcher is a named star-only control with a supplementary tooltip", async ({
    page,
  }, info) => {
    const calls = apiCalls(page);
    await page.goto(start(info.project.name, "/"));
    const control = launcher(page);
    await expect(control).toHaveAccessibleName("Abrir el asistente de Pequeverso");
    await expect(control).toHaveText("");
    await expect(control.locator("img")).toHaveCount(0);
    await expect(control.locator("svg")).toHaveCount(1);
    const bounds = await control.boundingBox();
    expect(bounds?.width).toBeGreaterThanOrEqual(44);
    expect(bounds?.height).toBeGreaterThanOrEqual(44);
    await control.focus();
    await expect(page.getByRole("tooltip")).toHaveText("Abrir el asistente de Pequeverso");
    expect(calls).toHaveLength(0);
    await control.press("Enter");
    await expect(panel(page)).toBeVisible();
    await expect(panel(page)).toHaveAttribute("data-phase", "ready");
    await shot(page, info.project.name, "star-launcher-open");
  });

  for (const width of [320, 390]) {
    test(`the AI disclosure is visible on first open, inside the panel header (${width}px)`, async ({
      page,
    }, info) => {
      await page.setViewportSize({ width, height: 640 });
      await page.goto(start(info.project.name, "/"));
      await openPanel(page);
      const disclosure = panel(page).getByTestId("assistant-ai-disclosure");
      await expect(disclosure).toBeVisible();
      await expect(disclosure).toHaveText("Asistente con IA. Usa la información de la tienda.");
      await expect(panel(page).getByTestId("assistant-ai-badge")).toBeVisible();
      await expect(panel(page)).toHaveAttribute(
        "aria-describedby",
        (await disclosure.getAttribute("id")) ?? "",
      );
      const [box, view] = [await disclosure.boundingBox(), page.viewportSize()];
      expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(view?.width ?? 0);
      expect(box?.y ?? 0).toBeLessThan(view?.height ?? 0);
      // Readable: 12 px or larger, not a hidden or clipped text.
      const size = await disclosure.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      expect(size).toBeGreaterThanOrEqual(12);
    });
  }

  for (const width of [320, 390]) {
    test(`a partial resource selection is distinguished from the full nine-PDF kit at 200 percent (${width}px)`, async ({
      page,
    }) => {
      const extra = grafismoResources.find((resource) => resource.id === "silabas-en-tus-manos");
      if (!extra) throw new Error("The regression needs an actual published kit resource");
      const sample = readFileSync(
        "contracts/assistant-api/examples/stream.recommendation.sse",
        "utf8",
      );
      // This is a deterministic presentation fixture, not a backend/model/persistence claim.
      const body = sample
        .split("\n")
        .map((line) => {
          if (!line.startsWith("data: ")) return line;
          const event = JSON.parse(line.slice(6)) as Record<string, unknown>;
          if (event.type !== "message.completed") return line;
          const message = event.message as Record<string, unknown>;
          const selected = message.resources as unknown[];
          if (selected.length !== 2)
            throw new Error("Review the pinned recommendation example selection");
          return `data: ${JSON.stringify({
            ...event,
            message: {
              ...message,
              resources: [
                ...selected,
                {
                  id: `grafismo-fonetico/${extra.id}`,
                  product_id: "grafismo-fonetico",
                  title: extra.title,
                  pages: extra.pages,
                  description: extra.description,
                  image: null,
                },
              ],
            },
          })}`;
        })
        .join("\n");
      await page.route(`${API}/api/v1/messages`, (route) =>
        route.fulfill({
          status: 200,
          contentType: "text/event-stream",
          body,
        }),
      );
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/soporte/");
      await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
      await openPanel(page);
      await ask(page, "¿Qué materiales del kit pueden servir para empezar?");
      await expect(panel(page)).toHaveAttribute("data-phase", "completed");
      const product = panel(page).getByRole("article", { name: "Grafismo Fonético" });
      await expect(product.getByText(/Kit imprimible de 9 PDF y 414 páginas/)).toHaveCount(1);
      await expect(product.getByText(/^Referencia del catálogo del .+\.$/)).toHaveCount(1);
      await expect(product.getByText(/Precio confirmado/)).toHaveCount(0);
      const badge = product.getByText("3 destacados", { exact: true });
      await badge.scrollIntoViewIfNeeded();
      await expect(badge).toBeInViewport();
      await expect(product.getByText("3 recursos", { exact: true })).toHaveCount(0);
      const selection = panel(page).getByRole("region", {
        name: "Materiales destacados",
        exact: true,
      });
      await expect(
        selection.getByText("Selección para esta respuesta", { exact: true }),
      ).toHaveCount(1);
      await expect(selection.getByRole("listitem")).toHaveCount(3);
      await selection.getByRole("heading").scrollIntoViewIfNeeded();
      await expect(selection.getByRole("heading")).toBeInViewport();
      const faults = await panel(page).evaluate((surface) => {
        const box = surface.getBoundingClientRect();
        const walker = document.createTreeWalker(surface, NodeFilter.SHOW_TEXT);
        const failures: string[] = [];
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const parent = node.parentElement;
          if (
            !parent ||
            !node.textContent?.trim() ||
            parent.closest(".sr-only, [aria-hidden='true']") ||
            !parent.checkVisibility()
          )
            continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          const bounds = [box];
          for (
            let ancestor: Element | null = parent;
            ancestor && ancestor !== surface;
            ancestor = ancestor.parentElement
          ) {
            if (getComputedStyle(ancestor).overflowX !== "visible")
              bounds.push(ancestor.getBoundingClientRect());
          }
          if (
            [...range.getClientRects()].some(
              (rect) =>
                rect.width > 0 &&
                bounds.some((bound) => rect.left < bound.left - 1 || rect.right > bound.right + 1),
            )
          )
            failures.push(node.textContent.trim());
        }
        return {
          width: document.documentElement.scrollWidth,
          viewport: window.innerWidth,
          failures,
        };
      });
      expect(faults).toEqual({ width, viewport: width, failures: [] });
      await page.screenshot({
        path: `${SHOTS}/resource-selection-${test.info().project.name}-${width}.png`,
        animations: "disabled",
      });
    });
  }

  test("short question chips retain and send the complete API question", async ({ page }, info) => {
    const calls = apiCalls(page);
    await page.goto(start(info.project.name, "/soporte/"));
    await openPanel(page);
    const question = "¿Qué incluye Grafismo Fonético?";
    const chip = panel(page).getByRole("button", { name: question, exact: true });
    await expect(chip).toHaveText("Qué incluye");
    await expect(chip).toHaveAttribute("title", question);
    await chip.click();
    await expect(panel(page)).toHaveAttribute("data-phase", "completed");
    const messages = calls.filter(
      (call) => call.url().endsWith("/api/v1/messages") && call.method() === "POST",
    );
    expect(messages).toHaveLength(1);
    expect(messages[0]?.postDataJSON().content).toBe(question);
    await expect(
      panel(page)
        .getByRole("list", { name: "Conversación con el asistente" })
        .getByRole("paragraph")
        .filter({ hasText: question }),
    ).toBeVisible();
  });

  test("unrecognized question labels stay literal even for inherited object names", async ({
    page,
  }, info) => {
    const questions = ["__proto__", "constructor", "toString", "¿Una pregunta nueva sin etiqueta?"];
    await page.route(`${API}/api/v1/session`, async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const response = await route.fetch();
      const payload: unknown = await response.json();
      if (!payload || typeof payload !== "object" || Array.isArray(payload))
        throw new Error("Invalid fixture session");
      // Replace only opening-question metadata; auth/session response and provider remain real fixtures.
      await route.fulfill({ response, json: { ...payload, starters: questions } });
    });
    await page.goto(start(info.project.name, "/soporte/"));
    await openPanel(page);
    for (const question of questions) {
      const chip = panel(page).getByRole("button", { name: question, exact: true });
      await expect(chip).toHaveText(question);
      await expect(chip).toHaveAttribute("title", question);
    }
    await expect(composer(page)).toBeEnabled();
  });

  test("answers a question with a streamed, grounded answer", async ({ page }, info) => {
    const calls = apiCalls(page);
    // Exercise a resize notification before the browser delivers the reader's scroll event.
    // Retain the real observer and its callback rather than adding a production test hook.
    await page.addInitScript(() => {
      const NativeObserver = window.ResizeObserver;
      window.ResizeObserver = class extends NativeObserver {
        constructor(callback: ResizeObserverCallback) {
          super(callback);
          const observe = this.observe.bind(this);
          this.observe = (target, options) => {
            if (target.matches("ol[aria-label]") && target.closest("#pv-assistant-panel")) {
              (window as Window & { notifyTranscriptResize?: () => void }).notifyTranscriptResize =
                () => callback([], this);
            }
            observe(target, options);
          };
        }
      };
    });
    await page.goto(start(info.project.name, "/grafismo-fonetico/"));
    await openPanel(page);
    expect(calls.filter((c) => c.url().endsWith("/api/v1/session"))).toHaveLength(1);
    await expect(panel(page).getByRole("region", { name: "Preguntas para empezar" })).toBeVisible();
    await shot(page, info.project.name, "empty");
    await ask(page, "¿Qué incluye el kit?");
    await expect(panel(page)).toHaveAttribute("data-phase", /submitting|streaming/);
    await expect(panel(page)).toHaveAttribute("data-phase", "completed");
    const answer = panel(page)
      .getByRole("listitem")
      .filter({ has: page.getByRole("heading", { name: "Asistente" }) })
      .last();
    expect(((await answer.locator("p").first().textContent()) ?? "").trim().length).toBeGreaterThan(
      20,
    );
    const purchase = panel(page).getByRole("link", { name: "Ver opciones de compra" }).first();
    if (await purchase.count())
      await expect(purchase).toHaveAttribute("href", /^\/grafismo-fonetico\/#comprar$/);
    // A price is a dated catalog reference, not merchant confirmation; otherwise it is withheld.
    const referenced = await panel(page)
      .getByText(/Referencia del catálogo del/)
      .count();
    const withheld = await panel(page)
      .getByText("Consulta el precio vigente en la página del material")
      .count();
    if (await panel(page).getByRole("article").count())
      expect(referenced + withheld).toBeGreaterThan(0);
    await expect(panel(page).getByText(/Precio confirmado/)).toHaveCount(0);
    const message = calls.find((c) => c.url().endsWith("/api/v1/messages"));
    expect(message?.headers()["idempotency-key"]).toMatch(/^[A-Za-z0-9_-]{8,128}$/);
    expect(message?.headers()["x-csrf-token"]).toBeTruthy();
    expect(message?.url()).not.toContain("csrf");
    // The API session is a production-shaped cookie: __Host- prefix, Secure, HttpOnly, Lax, host-only.
    // (Cookies ignore ports, so on loopback the store's host shares the jar; production hosts differ.)
    const cookies = await page.context().cookies(API);
    const session = cookies.find((cookie) => cookie.name === "__Host-pv_assistant");
    expect(session).toMatchObject({
      secure: true,
      httpOnly: true,
      sameSite: "Lax",
      path: "/",
      domain: "127.0.0.1",
    });
    expect(await page.evaluate(() => document.cookie)).not.toContain("pv_assistant");
    await shot(page, info.project.name, "answer");
    const paragraph = answer.locator("p").first();
    let previousGeometry: { top: number; height: number; client: number } | undefined;
    // Completion is a protocol state; the observer may not have applied automatic following yet.
    // Wait for actual overflow and a stable bottom position without moving the scroller ourselves.
    await expect
      .poll(async () => {
        const geometry = await paragraph.evaluate((element) => {
          let scroller = element.parentElement;
          while (scroller && getComputedStyle(scroller).overflowY !== "auto")
            scroller = scroller.parentElement;
          if (!scroller) throw new Error("Transcript scroller was not found");
          return {
            top: scroller.scrollTop,
            height: scroller.scrollHeight,
            client: scroller.clientHeight,
          };
        });
        const stable =
          previousGeometry?.top === geometry.top &&
          previousGeometry.height === geometry.height &&
          previousGeometry.client === geometry.client;
        previousGeometry = geometry;
        return (
          stable &&
          geometry.height > geometry.client &&
          geometry.top > 0 &&
          geometry.height - geometry.top - geometry.client <= 72
        );
      })
      .toBe(true);
    const readingPadding = () =>
      paragraph.evaluate((element) => {
        const list = element.closest("ol");
        if (!list) throw new Error("Transcript list was not found");
        const style = getComputedStyle(list);
        return {
          start: Number.parseFloat(style.paddingInlineStart),
          end: Number.parseFloat(style.paddingInlineEnd),
        };
      });
    // Messages use the full reading column; showing a header action must not rewrap them.
    const initialPadding = await readingPadding();
    expect(initialPadding.end).toBe(initialPadding.start);
    const reader = await paragraph.evaluate((element) => {
      let scroller = element.parentElement;
      while (scroller && getComputedStyle(scroller).overflowY !== "auto")
        scroller = scroller.parentElement;
      if (!scroller) throw new Error("Transcript scroller was not found");
      const before = scroller.scrollTop;
      scroller.scrollTop = 0;
      const after = scroller.scrollTop;
      // The reader has already moved; force resize before the scroll event is delivered.
      if (!(after < before)) throw new Error(`Reader did not move upward: ${before} → ${after}`);
      const notify = (window as Window & { notifyTranscriptResize?: () => void })
        .notifyTranscriptResize;
      if (!notify) throw new Error("Transcript resize observer was not captured");
      notify();
      return { before, after, afterResize: scroller.scrollTop };
    });
    expect(reader.after).toBeLessThan(reader.before);
    expect(reader.afterResize).toBe(reader.after);
    await expect(paragraph).toBeInViewport();
    const jump = panel(page).getByRole("button", { name: "Ir a la última respuesta" });
    await expect(jump).toBeVisible();
    await expect(
      panel(page).locator("header").getByRole("button", { name: "Ir a la última respuesta" }),
    ).toBeVisible();
    await expect.poll(readingPadding).toEqual(initialPadding);
    await expect
      .poll(() =>
        paragraph.evaluate((element) => {
          let scroller = element.parentElement;
          while (scroller && getComputedStyle(scroller).overflowY !== "auto")
            scroller = scroller.parentElement;
          if (!scroller) throw new Error("Transcript scroller was not found");
          return scroller.scrollTop;
        }),
      )
      .toBe(reader.after);
    await jump.focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(jump).toBeFocused();
    const jumpTooltip = page.getByRole("tooltip", { name: "Ir a la última respuesta" });
    await expect(jumpTooltip).toBeVisible();
    await expect
      .poll(() =>
        jumpTooltip.evaluate((tooltip) => {
          const bounds = tooltip.getBoundingClientRect();
          const hit = document.elementFromPoint(
            bounds.x + bounds.width / 2,
            bounds.y + bounds.height / 2,
          );
          return hit === tooltip || (hit !== null && tooltip.contains(hit));
        }),
      )
      .toBe(true);
    if (isMobile(info.project.name))
      await shot(page, info.project.name, "final-answer-text-visible");
    await jump.click();
    await expect(jump).toBeHidden();
    await expect(
      panel(page).getByRole("list", { name: "Conversación con el asistente" }).locator(".."),
    ).toBeFocused();
    await expect.poll(readingPadding).toEqual(initialPadding);
    await expect
      .poll(() =>
        paragraph.evaluate((element) => {
          let scroller = element.parentElement;
          while (scroller && getComputedStyle(scroller).overflowY !== "auto")
            scroller = scroller.parentElement;
          if (!scroller) throw new Error("Transcript scroller was not found");
          return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
        }),
      )
      .toBeLessThanOrEqual(72);
  });

  test("stops a streaming answer", async ({ page }, info) => {
    await page.goto(start(info.project.name, "/"));
    await openPanel(page);
    await ask(page, "¿Cómo se usa el material en casa, paso a paso?");
    await expect(panel(page)).toHaveAttribute("data-phase", "streaming");
    // Keyboard activation (a real user path) avoids WebKit's frame-stability wait while the page renders.
    await panel(page).getByRole("button", { name: "Detener respuesta" }).focus();
    await page.keyboard.press("Enter");
    await expect(panel(page)).toHaveAttribute("data-phase", "cancelled");
    await expect(panel(page).getByText("Detuviste la respuesta.")).toBeVisible();
    await expect(composer(page)).toBeEnabled();
    await shot(page, info.project.name, "cancelled");
  });

  test("minimizing keeps the conversation and lets an authorized answer finish", async ({
    page,
  }, info) => {
    await page.goto(start(info.project.name, "/"));
    await openPanel(page);
    await ask(page, "¿Para qué edades es?");
    await expect(panel(page)).toHaveAttribute("data-phase", /submitting|streaming/);
    await panel(page).getByRole("button", { name: "Minimizar asistente" }).focus();
    await page.keyboard.press("Enter");
    await expect(panel(page)).toBeHidden();
    await expect(launcher(page)).toBeFocused();
    await expect(launcher(page)).toHaveAttribute("aria-label", /respuesta nueva/);
    // Hidden panel content is not reachable with the keyboard.
    for (let i = 0; i < 6; i++) await page.keyboard.press("Tab");
    expect(
      await page.evaluate(() =>
        document.querySelector("#pv-assistant-panel")?.contains(document.activeElement),
      ),
    ).toBe(false);
    await launcher(page).click();
    await expect(panel(page)).toHaveAttribute("data-phase", "completed");
    await expect(panel(page).getByText("¿Para qué edades es?")).toBeVisible();
    await expect(launcher(page)).not.toHaveAttribute("aria-label", /respuesta nueva/);
  });

  test("keyboard: Enter sends, Shift+Enter adds a line, Escape minimizes and restores focus", async ({
    page,
  }, info) => {
    test.skip(isMobile(info.project.name), "hardware keyboard flow");
    await page.goto(start(info.project.name, "/"));
    await launcher(page).focus();
    await page.keyboard.press("Enter");
    await expect(composer(page)).toBeFocused();
    await page.keyboard.type("Hola");
    await page.keyboard.press("Shift+Enter");
    await page.keyboard.type("¿qué incluye?");
    await expect(composer(page)).toHaveValue("Hola\n¿qué incluye?");
    await page.keyboard.press("Enter");
    await expect(composer(page)).toHaveValue("");
    await expect(panel(page)).toHaveAttribute("data-phase", "completed");
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeHidden();
    await expect(launcher(page)).toBeFocused();
  });

  test("Escape during an IME composition does not minimize", async ({ page }, info) => {
    await page.goto(start(info.project.name, "/"));
    await openPanel(page);
    await composer(page).evaluate((field) => {
      field.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", isComposing: true, bubbles: true }),
      );
      field.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Process", keyCode: 229, bubbles: true }),
      );
    });
    await expect(panel(page)).toBeVisible();
    await composer(page).press("Escape");
    await expect(panel(page)).toBeHidden();
  });

  test("expands in the page and restores", async ({ page }, info) => {
    test.skip(isMobile(info.project.name), "phones always use the near-full-screen surface");
    await page.goto(start(info.project.name, "/grafismo-fonetico/"));
    await openPanel(page);
    // Compact: a named, non-modal region; the page stays usable and its motion keeps running.
    await expect(page.getByRole("region", { name: "Asistente de Pequeverso" })).toBeVisible();
    expect(
      await page.evaluate(() => Boolean(document.querySelector("main")?.closest("[inert]"))),
    ).toBe(false);
    await expect(page.locator("html")).not.toHaveAttribute("data-motion-hold", "");
    const compact = await panel(page).boundingBox();
    expect(compact?.width ?? 0).toBeLessThanOrEqual(416);
    expect(compact?.height ?? 0).toBeLessThanOrEqual(560);
    const starterButtons = panel(page)
      .getByRole("region", { name: "Preguntas para empezar" })
      .getByRole("button");
    const composer = await panel(page)
      .getByRole("textbox", { name: "Escribe tu pregunta" })
      .boundingBox();
    for (const starter of await starterButtons.all()) {
      const bounds = await starter.boundingBox();
      expect(bounds).not.toBeNull();
      if (!bounds || !composer) throw new Error("Opening questions and composer must be laid out");
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(composer.y);
      await expect(starter).toHaveAccessibleName(/.+/);
      expect(
        await starter.evaluate((button) => {
          const box = button.getBoundingClientRect();
          return button.contains(
            document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
          );
        }),
      ).toBe(true);
    }
    await shot(page, info.project.name, "compact");
    await panel(page).getByRole("button", { name: "Ampliar panel" }).click();
    await expect(panel(page)).toHaveAttribute("data-size", "expanded");
    // Expanded: a modal dialog; background inert, page motion held, Tab stays inside.
    await expect(page.getByRole("dialog", { name: "Asistente de Pequeverso" })).toHaveAttribute(
      "aria-modal",
      "true",
    );
    expect(
      await page.evaluate(() => Boolean(document.querySelector("main")?.closest("[inert]"))),
    ).toBe(true);
    await expect(page.locator("html")).toHaveAttribute("data-motion-hold", "");
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      expect(
        await page.evaluate(() =>
          document.querySelector("#pv-assistant-panel")?.contains(document.activeElement),
        ),
      ).toBe(true);
    }
    const box = await panel(page).boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(800);
    await ask(page, "¿Qué incluye el kit?");
    await expect(panel(page)).toHaveAttribute("data-phase", "completed");
    await shot(page, info.project.name, "expanded");
    await panel(page).getByRole("button", { name: "Reducir panel" }).click();
    await expect(panel(page)).toHaveAttribute("data-size", "compact");
    expect(
      await page.evaluate(() => Boolean(document.querySelector("main")?.closest("[inert]"))),
    ).toBe(false);
    await expect(page.locator("html")).not.toHaveAttribute("data-motion-hold", "");
  });

  test("uses a near-full-screen surface on phones, portrait and landscape", async ({
    page,
  }, info) => {
    test.skip(!isMobile(info.project.name), "phone geometry");
    const calls = apiCalls(page);
    await page.goto(start(info.project.name, "/grafismo-fonetico/"));
    await openPanel(page);
    await ask(page, "¿Qué incluye el kit?");
    await expect(panel(page)).toHaveAttribute("data-phase", "completed");
    const sent = calls
      .filter((call) => call.url().endsWith("/api/v1/messages"))
      .at(-1)
      ?.postDataJSON();
    expect(sent.context.presentation).toBe("expanded");
    const viewport = page.viewportSize();
    const box = await panel(page).boundingBox();
    expect(box?.width).toBeCloseTo(viewport?.width ?? 0, 0);
    expect(box?.height ?? 0).toBeGreaterThan((viewport?.height ?? 0) * 0.9);
    await expect(page.getByRole("dialog", { name: "Asistente de Pequeverso" })).toHaveAttribute(
      "aria-modal",
      "true",
    );
    await expect(page.locator("html")).toHaveAttribute("data-motion-hold", "");
    await shot(page, info.project.name, "portrait");
    if (viewport) await page.setViewportSize({ width: viewport.height, height: viewport.width });
    await expect(panel(page)).toBeVisible();
    const field = composer(page);
    await field.fill("Borrador que debe conservarse al cambiar de tamaño");
    const fieldBox = await field.boundingBox();
    const visual = await page.evaluate(() => ({
      top: visualViewport?.offsetTop ?? 0,
      height: visualViewport?.height ?? innerHeight,
    }));
    expect(fieldBox?.y ?? -1).toBeGreaterThanOrEqual(visual.top);
    expect((fieldBox?.y ?? 0) + (fieldBox?.height ?? 0)).toBeLessThanOrEqual(
      visual.top + visual.height + 1,
    );
    await expect(field).toHaveValue("Borrador que debe conservarse al cambiar de tamaño");
    const landscape = await panel(page).boundingBox();
    expect(landscape?.height ?? 0).toBeGreaterThan((viewport?.width ?? 0) * 0.85);
    await shot(page, info.project.name, "landscape");
    await panel(page).getByRole("button", { name: "Minimizar asistente" }).click();
    await expect(page.locator("html")).not.toHaveAttribute("data-motion-hold", "");
    expect(
      await page.evaluate(() => Boolean(document.querySelector("main")?.closest("[inert]"))),
    ).toBe(false);
    await expect(launcher(page)).toBeFocused();
  });

  test("client navigation and a reload keep the conversation", async ({ page }, info) => {
    const calls = apiCalls(page);
    await page.goto(start(info.project.name, "/"));
    await openPanel(page);
    await ask(page, "¿Qué incluye el kit?");
    await expect(panel(page)).toHaveAttribute("data-phase", "completed");
    const productLink = panel(page).getByRole("link", { name: "Ver el material" }).first();
    if (await productLink.count()) {
      await productLink.click();
      await expect(page).toHaveURL(/\/grafismo-fonetico\/$/);
      if (isMobile(info.project.name)) {
        // Keyboard activation: the landing may still be painting its decorative layers.
        await launcher(page).focus();
        await page.keyboard.press("Enter");
      }
      await expect(panel(page).getByText("¿Qué incluye el kit?")).toBeVisible();
      expect(calls.filter((c) => c.url().endsWith("/api/v1/session"))).toHaveLength(1);
    }
    // A fresh document load (reload, or a full load of the start page in WebKit, see `start`).
    if (info.project.name.startsWith("webkit")) await page.goto(start(info.project.name, "/"));
    else await page.reload();
    await openPanel(page);
    // The API restores the history from its host-only session cookie (cross-origin, same-site).
    await expect(panel(page).getByText("¿Qué incluye el kit?")).toBeVisible();
  });

  test("sends only negotiated public context and keeps the first opened path across client navigation", async ({
    page,
  }, info) => {
    test.skip(
      info.project.name !== "chromium-desktop",
      "wire context is engine-independent; navigation is covered in every engine",
    );
    const calls = apiCalls(page);
    await page.goto("/soporte/?synthetic=private#fragment");
    await openPanel(page);
    await ask(page, "¿Qué incluye el kit?");
    await expect(panel(page)).toHaveAttribute("data-phase", "completed");
    const first = calls
      .filter((call) => call.url().endsWith("/api/v1/messages"))
      .at(-1)
      ?.postDataJSON();
    expect(first.context).toEqual({
      opened_path: "/soporte/",
      current_path: "/soporte/",
      presentation: "compact",
    });
    await panel(page).getByRole("button", { name: "Ampliar panel" }).click();
    await panel(page).getByRole("link", { name: "Ver el material", exact: true }).first().click();
    await expect(page).toHaveURL(/\/grafismo-fonetico\/$/);
    await launcher(page).focus();
    await launcher(page).press("Enter");
    await ask(page, "¿Cómo se utiliza el material?");
    await expect(panel(page)).toHaveAttribute("data-phase", "completed");
    const second = calls
      .filter((call) => call.url().endsWith("/api/v1/messages"))
      .at(-1)
      ?.postDataJSON();
    expect(second.context).toEqual({
      opened_path: "/soporte/",
      current_path: "/grafismo-fonetico/",
      presentation: "expanded",
    });
    expect(second.locale).toBe("es");
    expect(second.response_language).toBe("es");
    expect(calls.filter((call) => call.url().endsWith("/api/v1/session"))).toHaveLength(1);
    await shot(page, info.project.name, "context-preserved-navigation");
  });

  test("Spanish interface keeps its runtime, history and draft without a language selector", async ({
    page,
  }, info) => {
    test.skip(
      info.project.name !== "chromium-desktop",
      "locale and request profile are engine-independent; continuity is covered in every engine",
    );
    const calls = apiCalls(page);
    await page.goto("/soporte/");
    await openPanel(page);
    await expect(panel(page)).toHaveAttribute("lang", "es");
    await expect(
      panel(page).getByRole("heading", { name: "Asistente de Pequeverso", exact: true }),
    ).toBeVisible();
    await expect(
      panel(page).getByRole("heading", { name: "Asistente Pequeverso", exact: true }),
    ).toHaveCount(0);
    // The disclosure is visible at first use: a decorative "IA" chip and the sentence, both in the header.
    await expect(panel(page).locator("header").getByText("IA", { exact: true })).toHaveCount(1);
    await expect(panel(page).getByTestId("assistant-ai-disclosure")).toBeVisible();
    await expect(panel(page).getByRole("combobox")).toHaveCount(0);
    await expect(panel(page).locator("select")).toHaveCount(0);
    await expect(
      panel(page).getByText("No escribas datos personales ni de tus hijos."),
    ).toHaveCount(0);
    await expect(
      panel(page).getByRole("link", { name: "Cómo tratamos tus mensajes" }),
    ).toHaveAttribute("href", "/privacidad/");
    await ask(page, "¿Qué incluye el kit?");
    await expect(panel(page)).toHaveAttribute("data-phase", "completed");
    await composer(page).fill("Mi borrador sin enviar");
    await panel(page).getByRole("button", { name: "Ampliar panel" }).click();
    await expect(composer(page)).toHaveValue("Mi borrador sin enviar");
    for (const width of [320, 390, 320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(composer(page)).toHaveValue("Mi borrador sin enviar");
      await expect(panel(page).getByText("¿Qué incluye el kit?", { exact: true })).toHaveCount(1);
      await expect(panel(page)).toHaveAttribute("data-phase", "completed");
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await panel(page).getByRole("button", { name: "Minimizar asistente" }).click();
    await expect(launcher(page)).toHaveAccessibleName("Abrir el asistente de Pequeverso");
    await launcher(page).press("Enter");
    await expect(composer(page)).toHaveValue("Mi borrador sin enviar");
    await expect(panel(page).getByText("¿Qué incluye el kit?", { exact: true })).toBeVisible();
    await expect(panel(page).getByRole("combobox")).toHaveCount(0);
    expect(calls.filter((call) => call.url().endsWith("/api/v1/session"))).toHaveLength(1);
    const sends = calls.filter(
      (call) => call.url().endsWith("/api/v1/messages") && call.method() === "POST",
    );
    expect(sends).toHaveLength(1);
    expect(sends[0]?.postDataJSON().locale).toBe("es");
    expect(sends[0]?.postDataJSON().response_language).toBe("es");
    await shot(page, info.project.name, "spanish-only-preserved-history-draft");
  });

  test("ordinary English input receives Spanish output while interface stays Spanish", async ({
    page,
  }, info) => {
    test.skip(
      info.project.name !== "chromium-desktop",
      "output language is API behavior; one browser exercises its real fixture response",
    );
    const calls = apiCalls(page);
    await page.goto("/soporte/");
    await openPanel(page);
    await ask(page, "What is included in the kit and how do I print it?");
    await expect(panel(page)).toHaveAttribute("data-phase", "completed");
    await expect(panel(page)).toHaveAttribute("lang", "es");
    await expect(panel(page).locator('[lang="en"]')).toHaveCount(0);
    await expect(panel(page).locator('[lang="es"]').first()).toBeVisible();
    expect(
      calls
        .filter((call) => call.url().endsWith("/api/v1/messages"))
        .at(-1)
        ?.postDataJSON().locale,
    ).toBe("es");
  });

  test("old API revision refuses native Spanish generation with a safe connection state", async ({
    page,
  }, info) => {
    test.skip(
      info.project.name !== "chromium-desktop",
      "revision negotiation is engine-independent",
    );
    const calls = apiCalls(page);
    await page.route(`${API}/api/v1/session`, async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      await route.fulfill({ response, json: { ...body, contract_revision: "1.3" } });
    });
    await page.goto("/soporte/");
    await launcher(page).click();
    await expect(panel(page)).toHaveAttribute("data-phase", "failed");
    await expect(
      panel(page).getByText("No pudimos conectar con el asistente.", { exact: true }),
    ).toBeVisible();
    await expect(composer(page)).toHaveCount(0);
    expect(calls.filter((call) => call.url().endsWith("/api/v1/messages"))).toHaveLength(0);
    expect(calls.filter((call) => call.url().endsWith("/api/v1/session"))).toHaveLength(1);
    await panel(page).getByRole("button", { name: "Reintentar conexión" }).click();
    await expect(panel(page)).toHaveAttribute("data-phase", "failed");
    expect(calls.filter((call) => call.url().endsWith("/api/v1/session"))).toHaveLength(2);
    expect(calls.filter((call) => call.url().endsWith("/api/v1/messages"))).toHaveLength(0);
  });

  test("explicit requests for other response languages stay Spanish-only", async ({
    page,
  }, info) => {
    test.skip(
      info.project.name !== "chromium-desktop",
      "Spanish response policy uses the real fixture API",
    );
    const calls = apiCalls(page);
    await page.goto("/soporte/");
    await openPanel(page);
    for (const question of [
      "Answer in English: what is included?",
      "Responde em português: o que inclui?",
      "Antworte auf Deutsch: was ist enthalten?",
    ]) {
      await ask(page, question);
      await expect(panel(page)).toHaveAttribute("data-phase", "completed");
    }
    const messages = panel(page).getByRole("list", { name: "Conversación con el asistente" });
    await expect(messages.locator('[lang="en"]')).toHaveCount(0);
    await expect(
      messages.getByText("Por ahora respondo solo en español.", { exact: true }),
    ).toHaveCount(3);
    const requests = calls.filter((call) => call.url().endsWith("/api/v1/messages"));
    expect(requests).toHaveLength(3);
    for (const request of requests) expect(request.postDataJSON().response_language).toBe("es");
  });

  test("deletes the conversation only after confirmation", async ({ page }, info) => {
    const calls = apiCalls(page);
    await page.goto(start(info.project.name, "/"));
    await openPanel(page);
    await ask(page, "¿Para qué edades es?");
    await expect(panel(page)).toHaveAttribute("data-phase", "completed");
    await panel(page).getByRole("button", { name: "Nueva conversación" }).click();
    const confirm = panel(page).getByRole("dialog", { name: "¿Empezar de nuevo?" });
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Cancelar" }).click();
    await expect(panel(page).getByText("¿Para qué edades es?")).toBeVisible();
    await panel(page).getByRole("button", { name: "Nueva conversación" }).click();
    await panel(page).getByRole("button", { name: "Borrar" }).click();
    await expect(panel(page).getByRole("region", { name: "Preguntas para empezar" })).toBeVisible();
    expect(await panel(page).evaluate((element) => element.contains(document.activeElement))).toBe(
      true,
    );
    const greeting = panel(page).getByRole("list", { name: "Conversación con el asistente" });
    const greetingWidth = await greeting.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        start: Number.parseFloat(style.paddingInlineStart),
        end: Number.parseFloat(style.paddingInlineEnd),
      };
    });
    expect(greetingWidth.start).toBe(greetingWidth.end);
    await greeting.locator("..").evaluate((element) => {
      element.scrollTop = element.scrollHeight;
      element.dispatchEvent(new Event("scroll"));
      element.scrollTop = 0;
      element.dispatchEvent(new Event("scroll"));
    });
    await expect(panel(page).getByRole("button", { name: "Ir a la última respuesta" })).toHaveCount(
      0,
    );
    expect(calls.some((c) => c.method() === "DELETE" && c.url().endsWith("/api/v1/session"))).toBe(
      true,
    );
  });

  test("clear confirmation preserves draft and consumes Escape from header controls", async ({
    page,
  }) => {
    await page.goto("/soporte/");
    await openPanel(page);
    await ask(page, "¿Para qué edades es?");
    await expect(panel(page)).toHaveAttribute("data-phase", "completed");
    await composer(page).fill("Mi borrador sin enviar");
    const trigger = panel(page).getByRole("button", { name: "Nueva conversación" });
    await trigger.click();
    await expect(composer(page)).toBeHidden();
    const headerControl = panel(page).getByRole("button", { name: "Minimizar asistente" });
    await headerControl.focus();
    await headerControl.press("Escape");
    await expect(panel(page).getByRole("dialog", { name: "¿Empezar de nuevo?" })).toBeHidden();
    await expect(panel(page)).toBeVisible();
    await expect(trigger).toBeFocused();
    await expect(composer(page)).toHaveValue("Mi borrador sin enviar");
    await expect(panel(page).locator("[inert]")).toHaveCount(0);
  });

  test("confirmed clear keeps focus stable without stealing a visitor's later focus", async ({
    page,
  }) => {
    await page.goto("/soporte/");
    await openPanel(page);
    await ask(page, "¿Para qué edades es?");
    await expect(panel(page)).toHaveAttribute("data-phase", "completed");
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(`${API}/api/v1/session`, async (route) => {
      if (route.request().method() === "DELETE") await gate;
      await route.continue();
    });
    await panel(page).getByRole("button", { name: "Nueva conversación" }).click();
    await panel(page).getByRole("button", { name: "Borrar" }).click();
    await expect(panel(page)).toBeFocused();
    const headerControl = panel(page).getByRole("button", { name: "Minimizar asistente" });
    await headerControl.focus();
    release();
    await expect(panel(page)).toHaveAttribute("data-phase", "ready");
    await expect(headerControl).toBeFocused();
  });

  for (const width of [320, 390]) {
    for (const height of [420, 360]) {
      test(`header controls align and Spanish clear confirmation fits ${width}x${height}px at enlarged text`, async ({
        page,
      }, info) => {
        await page.goto("/soporte/");
        await openPanel(page);
        await expect(panel(page).getByRole("combobox")).toHaveCount(0);
        // Ready can precede the panel's finite entrance animation. Measure its final layout,
        // without waiting for descendant typing indicators or relaxing the 44 px target.
        await panel(page).evaluate(async (element) => {
          await Promise.all(
            element
              .getAnimations()
              .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime))
              .map((animation) => animation.finished),
          );
        });
        const controls = panel(page).locator("header button");
        for (const control of await controls.all()) {
          const box = await control.boundingBox();
          expect(box).not.toBeNull();
          expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
          expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
        }
        await ask(page, "¿Para qué edades es?");
        await expect(panel(page)).toHaveAttribute("data-phase", "completed");
        await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
        await page.setViewportSize({ width, height });
        const trigger = panel(page).getByRole("button", {
          name: "Nueva conversación",
        });
        await trigger.click();
        const confirmation = panel(page).getByRole("dialog", {
          name: "¿Empezar de nuevo?",
        });
        await expect(confirmation).toBeVisible();
        await expect(panel(page).getByRole("textbox")).toBeHidden();
        await expect(panel(page).locator("[inert]")).toHaveCount(1);
        const geometry = await confirmation.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const parent = element.closest("#pv-assistant-panel");
          if (!parent) throw new Error("Confirmation is outside the assistant");
          const surface = parent.getBoundingClientRect();
          return {
            top: box.top,
            bottom: box.bottom,
            surfaceTop: surface.top,
            surfaceBottom: surface.bottom,
            left: box.left,
            right: box.right,
            surfaceLeft: surface.left,
            surfaceRight: surface.right,
            horizontalOverflow: element.scrollWidth - element.clientWidth,
          };
        });
        expect(geometry.top).toBeGreaterThanOrEqual(geometry.surfaceTop - 1);
        expect(geometry.bottom).toBeLessThanOrEqual(geometry.surfaceBottom + 1);
        expect(geometry.left).toBeGreaterThanOrEqual(geometry.surfaceLeft - 1);
        expect(geometry.right).toBeLessThanOrEqual(geometry.surfaceRight + 1);
        expect(geometry.horizontalOverflow).toBeLessThanOrEqual(1);
        for (const name of ["Cancelar", "Borrar"]) {
          const button = confirmation.getByRole("button", { name, exact: true });
          await button.focus();
          await expect(button).toBeInViewport();
          expect(
            await button.evaluate((element) => {
              const box = element.getBoundingClientRect();
              return element.contains(
                document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2),
              );
            }),
          ).toBe(true);
        }
        await shot(page, info.project.name, `clear-confirmation-es-${width}x${height}-200`);
        await confirmation.getByRole("button", { name: "Cancelar", exact: true }).press("Escape");
        await expect(confirmation).toBeHidden();
        await expect(panel(page)).toBeVisible();
        await expect(trigger).toBeFocused();
        await expect(panel(page).getByText("¿Para qué edades es?")).toHaveCount(1);
      });
    }
  }

  test("enabled mobile controls reflow at 200 percent and remain reachable in a reduced viewport", async ({
    page,
  }, info) => {
    test.skip(
      info.project.name.includes("mobile") || info.project.name.includes("reduced"),
      "one project per engine covers both explicit phone widths",
    );
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/soporte/");
      await openPanel(page);
      const initialFont = await composer(page).evaluate((element) =>
        Number.parseFloat(getComputedStyle(element).fontSize),
      );
      await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
      await composer(page).fill("Borrador conservado");
      const zoomFont = await composer(page).evaluate((element) =>
        Number.parseFloat(getComputedStyle(element).fontSize),
      );
      expect(zoomFont / initialFont).toBeGreaterThan(1.9);
      const overflow = await panel(page).evaluate((element) =>
        [...element.querySelectorAll("header, form, select, textarea, button, header > div")]
          .filter((node) => node.scrollWidth > node.clientWidth + 1)
          .map((node) => `${node.tagName}.${node.className}`),
      );
      expect(overflow).toEqual([]);
      const transcriptBounds = await panel(page)
        .getByRole("list", { name: "Conversación con el asistente" })
        .locator("..")
        .boundingBox();
      expect(transcriptBounds?.height).toBeGreaterThan(44);
      for (const control of [
        panel(page).getByRole("button", { name: "Minimizar asistente" }),
        composer(page),
      ]) {
        await control.focus();
        const bounds = await control.boundingBox();
        expect(bounds).not.toBeNull();
        if (!bounds) throw new Error("Control has no layout box");
        expect(bounds.x).toBeGreaterThanOrEqual(-1);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(width + 1);
        expect(bounds.y).toBeGreaterThanOrEqual(-1);
        expect(bounds.y + bounds.height).toBeLessThanOrEqual(845);
      }
      const starter = panel(page)
        .getByRole("region", { name: "Preguntas para empezar" })
        .getByRole("button")
        .last();
      await starter.focus();
      await expect(starter).toBeInViewport();
      const starterBox = await starter.boundingBox();
      expect(starterBox).not.toBeNull();
      if (!starterBox) throw new Error("Starter has no layout box");
      expect(starterBox.x).toBeGreaterThanOrEqual(-1);
      expect(starterBox.x + starterBox.width).toBeLessThanOrEqual(width + 1);
      await shot(page, info.project.name, `enabled-zoom-starters-${width}`);
      await composer(page).focus();
      await shot(page, info.project.name, `enabled-zoom-${width}`);
      await expect(panel(page).getByRole("combobox")).toHaveCount(0);
      await expect(panel(page)).toHaveAttribute("lang", "es");
      await expect(composer(page)).toHaveValue("Borrador conservado");
      await page.addStyleTag({ content: "html { font-size: 100% !important; }" });
      await page.setViewportSize({ width, height: 360 });
      await composer(page).focus();
      await expect(composer(page)).toHaveValue("Borrador conservado");
      await expect
        .poll(async () =>
          composer(page).evaluate((element) => {
            const bounds = element.getBoundingClientRect();
            const viewport = window.visualViewport;
            return (
              !!viewport &&
              bounds.bottom <= viewport.offsetTop + viewport.height + 1 &&
              bounds.top >= viewport.offsetTop - 1
            );
          }),
        )
        .toBe(true);
      const clipped = await panel(page).evaluate(
        (element) => element.scrollWidth > element.clientWidth + 1,
      );
      expect(clipped).toBe(false);
      await shot(page, info.project.name, `reduced-viewport-${width}`);
    }
  });

  test("long unbroken text and 200 % text size do not overflow", async ({ page }, info) => {
    await page.goto(start(info.project.name, "/"));
    await openPanel(page);
    // Scale after opening so the test can inspect the assistant controls and transcript directly.
    await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
    await ask(
      page,
      `¿Sirve este enlace https://pequeverso.com/${"muy-largo-".repeat(30)} para comprar Grafismo Fonético?`,
    );
    await expect(panel(page)).toHaveAttribute("data-phase", "completed");
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("Viewport was not set");
    for (const width of isMobile(info.project.name) ? [320, 390] : [viewport.width]) {
      await page.setViewportSize({ width, height: viewport.height });
      await expect
        .poll(() => panel(page).evaluate((element) => element.clientWidth))
        .toBeLessThanOrEqual(width);
      const overflow = await panel(page).evaluate((element) =>
        [...element.querySelectorAll("ol, p, li, a, button")]
          .filter(
            (node) =>
              node.scrollWidth > node.clientWidth + 1 &&
              getComputedStyle(node).overflowX !== "auto" &&
              !node.classList.contains("sr-only") &&
              getComputedStyle(node).display !== "inline",
          )
          .map((node) => `${node.tagName.toLowerCase()}.${node.className}`.slice(0, 120)),
      );
      expect(overflow).toEqual([]);
      const productTargets = await panel(page)
        .locator("article a")
        .evaluateAll((links) =>
          links.map((link) => {
            const bounds = link.getBoundingClientRect();
            return { width: bounds.width, height: bounds.height };
          }),
        );
      expect(productTargets.length).toBeGreaterThan(0);
      for (const target of productTargets) {
        expect(target.width).toBeGreaterThanOrEqual(44);
        expect(target.height).toBeGreaterThanOrEqual(44);
      }

      const box = await panel(page).boundingBox();
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(
        (page.viewportSize()?.width ?? 0) + 1,
      );
      const answerText = panel(page)
        .getByRole("listitem")
        .filter({ has: page.getByRole("heading", { name: "Asistente" }) })
        .last()
        .locator("p")
        .first();
      const readingPosition = await answerText.evaluate((paragraph) => {
        let scroller = paragraph.parentElement;
        while (scroller && getComputedStyle(scroller).overflowY !== "auto")
          scroller = scroller.parentElement;
        if (!scroller) throw new Error("Transcript scroller was not found");
        scroller.scrollTop +=
          paragraph.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
        return {
          top: scroller.scrollTop,
          offset: paragraph.getBoundingClientRect().top - scroller.getBoundingClientRect().top,
        };
      });
      await expect(answerText).toBeInViewport();
      const jump = panel(page).getByRole("button", { name: "Ir a la última respuesta" });
      await expect(jump).toBeVisible();
      await expect
        .poll(() =>
          answerText.evaluate((paragraph) => {
            let scroller = paragraph.parentElement;
            while (scroller && getComputedStyle(scroller).overflowY !== "auto")
              scroller = scroller.parentElement;
            if (!scroller) throw new Error("Transcript scroller was not found");
            return scroller.scrollTop;
          }),
        )
        .toBe(readingPosition.top);
      await expect
        .poll(() =>
          answerText.evaluate((paragraph, offset) => {
            let scroller = paragraph.parentElement;
            while (scroller && getComputedStyle(scroller).overflowY !== "auto")
              scroller = scroller.parentElement;
            if (!scroller) throw new Error("Transcript scroller was not found");
            return Math.abs(
              paragraph.getBoundingClientRect().top - scroller.getBoundingClientRect().top - offset,
            );
          }, readingPosition.offset),
        )
        .toBeLessThanOrEqual(1);
      const reading = await answerText.evaluate((paragraph) => {
        let scroller = paragraph.parentElement;
        while (scroller && getComputedStyle(scroller).overflowY !== "auto")
          scroller = scroller.parentElement;
        if (!scroller) throw new Error("Transcript scroller was not found");
        const jump = document.querySelector<HTMLButtonElement>(
          'button[aria-label="Ir a la última respuesta"]',
        );
        if (!jump) throw new Error("Jump control was not found");
        const area = scroller.getBoundingClientRect();
        const header = jump.closest("header");
        if (!header) throw new Error("Jump control must belong to the header");
        const toolbar = header.getBoundingClientRect();
        const text = paragraph.getBoundingClientRect();
        const control = jump.getBoundingClientRect();
        const targetStyle = getComputedStyle(jump);
        const line = Number.parseFloat(getComputedStyle(paragraph).lineHeight);
        const y = Math.max(area.top, text.top) + line / 2;
        const hit = document.elementFromPoint(text.left + 2, y);
        return {
          targetWidth: Number.parseFloat(targetStyle.width),
          targetHeight: Number.parseFloat(targetStyle.height),
          renderedWidth: control.width,
          renderedHeight: control.height,
          inside:
            control.top >= toolbar.top &&
            control.bottom <= toolbar.bottom &&
            control.left >= toolbar.left &&
            control.right <= toolbar.right,
          // A control may share the text's x range when it is above the transcript. Check
          // both axes: any actual intersection still fails, including an enlarged-text overlap.
          separate:
            text.right <= control.left ||
            text.left >= control.right ||
            text.bottom <= control.top ||
            text.top >= control.bottom,
          visibleLine: Math.min(text.bottom, area.bottom) - Math.max(text.top, area.top) >= line,
          readable: hit === paragraph || (hit !== null && paragraph.contains(hit)),
        };
      });
      const { renderedWidth, renderedHeight, ...readingGeometry } = reading;
      // CSS stays exactly 44px. DOMRect subtraction can differ by 0.00003px across engines;
      // separately verify the rendered size within 0.0005px without weakening any reading check.
      expect(renderedWidth).toBeCloseTo(44, 3);
      expect(renderedHeight).toBeCloseTo(44, 3);
      expect(readingGeometry).toEqual({
        targetWidth: 44,
        targetHeight: 44,
        inside: true,
        separate: true,
        visibleLine: true,
        readable: true,
      });
      await jump.focus();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Shift+Tab");
      await expect(jump).toBeFocused();
      const tooltip = page.getByRole("tooltip", { name: "Ir a la última respuesta" });
      await expect(tooltip).toBeVisible();
      await expect
        .poll(() =>
          tooltip.evaluate((element) => {
            const bounds = element.getBoundingClientRect();
            const hit = document.elementFromPoint(
              bounds.x + bounds.width / 2,
              bounds.y + bounds.height / 2,
            );
            return {
              contained:
                bounds.left >= -1 &&
                bounds.right <= innerWidth + 1 &&
                bounds.top >= -1 &&
                bounds.bottom <= innerHeight + 1,
              painted: hit === element || (hit !== null && element.contains(hit)),
            };
          }),
        )
        .toEqual({ contained: true, painted: true });
      await shot(page, info.project.name, `zoom-jump-tooltip-${width}`);
      await page.keyboard.press("Escape");
      await expect(tooltip).toBeHidden();
      await expect(panel(page)).toHaveAttribute("data-phase", "completed");
      await expect(jump).toBeFocused();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Shift+Tab");
      await expect(tooltip).toBeVisible();
      await composer(page).focus();
      await expect(tooltip).toBeHidden();
      await expect(panel(page)).toHaveAttribute("data-phase", "completed");
      await shot(page, info.project.name, `zoom-long-text-${width}`);
    }
  });

  test("an unreachable API leaves the store working and recovers on request", async ({
    page,
  }, info) => {
    await page.route(`${API}/**`, (route) => route.abort());
    await page.goto(start(info.project.name, "/grafismo-fonetico/"));
    await launcher(page).click();
    await expect(panel(page).getByText("No pudimos conectar con el asistente.")).toBeVisible();
    await shot(page, info.project.name, "connection-error");
    await panel(page).getByRole("button", { name: "Minimizar asistente" }).click();
    // The store keeps working: its own navigation (and, on the landing, the checkout link) is intact.
    await expect(page.locator("main a[href]").first()).toBeAttached();
    if (!info.project.name.startsWith("webkit"))
      await expect(page.locator('a[href^="https://pay.hotmart.com/"]').first()).toBeAttached();
    await page.unroute(`${API}/**`);
    await launcher(page).click();
    await panel(page).getByRole("button", { name: "Reintentar conexión" }).click();
    await expect(panel(page)).toHaveAttribute("data-phase", "ready");
    await shot(page, info.project.name, "connection-recovered");
  });

  test("an open panel is never covered by the consent banner, which stays usable", async ({
    page,
  }, info) => {
    await page.goto(start(info.project.name, "/"));
    const banner = page.getByTestId("consent-banner");
    await expect(banner).toBeVisible();
    // On phones the banner may cover the launcher until the visitor decides; keyboard still reaches it.
    await launcher(page).focus();
    await page.keyboard.press("Enter");
    await expect(panel(page)).toHaveAttribute("data-phase", /ready|completed/);
    const box = await composer(page).boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      const top = await page.evaluate(
        ([x, y]) =>
          document.elementFromPoint(x ?? 0, y ?? 0)?.closest("#pv-assistant-panel") !== null,
        [box.x + box.width / 2, box.y + box.height / 2],
      );
      expect(top, "the composer is the topmost element at its centre").toBe(true);
    }
    await ask(page, "¿Para qué edades es?");
    await expect(panel(page)).toHaveAttribute("data-phase", "completed");
    await panel(page).getByRole("button", { name: "Minimizar asistente" }).click();
    await expect(banner).toBeVisible();
    expect(await banner.evaluate((node) => node.closest("[inert]") === null)).toBe(true);
    await banner.getByRole("button", { name: "Rechazar" }).click();
    await expect(banner).toHaveCount(0);
  });

  test("has no axe violations (WCAG 2.2 AA) with an answer on screen", async ({ page }, info) => {
    test.skip(info.project.name.startsWith("webkit"), "axe runs on Chromium and Firefox");
    await page.goto(start(info.project.name, "/grafismo-fonetico/"));
    await openPanel(page);
    await ask(page, "¿Qué incluye el kit?");
    await expect(panel(page)).toHaveAttribute("data-phase", "completed");
    // A second answer repeats the product card: ids must stay unique (axe duplicate-id rules).
    await ask(page, "¿Cuánto cuesta el kit?");
    await expect(panel(page)).toHaveAttribute("data-phase", "completed");
    expect(await panel(page).getByRole("article").count()).toBeGreaterThan(1);
    const ids = await page
      .locator("#pv-assistant-panel [id]")
      .evaluateAll((nodes) => nodes.map((node) => node.id));
    expect(new Set(ids).size).toBe(ids.length);
    const results = await new AxeBuilder({ page })
      .include("#pv-assistant-panel")
      .include('[data-testid="assistant-launcher"]')
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      results.violations.map(
        (v) =>
          `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} ${n.failureSummary ?? ""}`.slice(0, 300)).join(" | ")}`,
      ),
    ).toEqual([]);
  });

  test("reduced motion keeps the panel still", async ({ page }, info) => {
    test.skip(info.project.name !== "chromium-reduced-motion", "reduced-motion project only");
    await page.goto(start(info.project.name, "/"));
    await openPanel(page);
    const motion = await panel(page).evaluate((element) => getComputedStyle(element).animationName);
    expect(motion).toBe("none");
    await ask(page, "¿Para qué edades es?");
    await expect(panel(page)).toHaveAttribute("data-phase", "completed");
  });
});
